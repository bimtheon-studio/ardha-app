// Intégration de l'analyse d'urbanisme (F-03) : API, worker et CLI sur des parcelles réelles du
// cadastre. Les communes de référence rejouent les réponses enregistrées du Géoportail de l'urbanisme
// (26/12/2026) ; les cas de panne et les géométries limites remplacent l'adaptateur.
import { CommandTestFactory } from 'nest-commander-testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { CliModule } from '../src/cli/cli.module.ts';
import type { AnalysisStep, Study, StudyZoning } from '../src/contracts/index.ts';
import { ZoningAnalyses } from '../src/ingestion/zoning-analyses.ts';
import { ZoningAnalyzer } from '../src/ingestion/zoning-analyzer.ts';
import { StudiesRepository } from '../src/studies/studies.repository.ts';
import { ZoningService } from '../src/studies/zoning.service.ts';
import { Gpu, type GpuFeature, type GpuLayer } from '../src/sources/gpu.ts';
import { RegulationPdf } from '../src/sources/regulation.ts';
import { RuleModel } from '../src/sources/rule-model.ts';
import { seedParcels } from './reference.ts';
import { signedIn } from './session.ts';
import { createTestApp, type TestApp } from './test-app.ts';

const AY96 = '94046000AY0096';
const AY97 = '94046000AY0097';
const ANNECY = '74010000AS0071';
const RNU = '37023000ZX0047';

/** Un rectangle qui couvre Maisons-Alfort, ou sa moitié ouest ou est. */
const box = (west: number, east: number) => ({
  type: 'Polygon',
  coordinates: [[[west, 48.7], [east, 48.7], [east, 48.9], [west, 48.9], [west, 48.7]]],
});
const feature = (properties: Record<string, unknown>, geometry: GpuFeature['geometry'] = box(2.3, 2.6)): GpuFeature => ({ properties, geometry });

const layers: Partial<Record<GpuLayer, GpuFeature[]>> = {
  'zone-urba': [
    feature({ libelle: 'UA', libelong: 'Centre ancien', typezone: 'U', idurba: '94046_PLU_20240101', datvalid: '20240101', urlfic: 'https://exemple.test/reglement.pdf' }),
    feature({ libelle: 'N', typezone: 'N', idurba: '94046_PLU_20240101', urlfic: 'reglement.pdf' }, box(3, 4)),
  ],
  'prescription-surf': [feature({ libelle: 'Emplacement réservé', txt: 'Élargissement de voie', typepsc: '05' }), feature({ libelle: 'Hors terrain', typepsc: '01' }, box(3, 4))],
  'assiette-sup-s': [feature({ suptype: 'AC1', typeass: 'Périmètre des abords', nomsuplitt: 'Abords de monument historique' })],
  document: [feature({ gpu_doc_id: 'abc123', du_type: 'PLU', grid_title: 'MAISONS-ALFORT', partition: 'DU_94046' })],
};

let down: GpuLayer[] = [];
function fakeGpu() {
  vi.spyOn(Gpu.prototype, 'features').mockImplementation(async (layer: GpuLayer) => {
    if (down.includes(layer)) throw new Error('HTTP 503');
    return layers[layer] ?? [];
  });
  vi.spyOn(Gpu.prototype, 'isRnu').mockResolvedValue(false);
}

let t: TestApp;
let cookie: string;
const http = () => request(t.app.getHttpServer());
const get = (path: string) => http().get(path).set('Cookie', cookie);
const post = (path: string, body: object = {}) => http().post(path).set('Cookie', cookie).send(body);

async function create(parcelIds = [AY96, AY97]): Promise<string> {
  const r = await post('/api/studies', { parcelIds });
  expect(r.status).toBe(201);
  return (r.body as Study).id;
}

async function analyzed(id: string): Promise<StudyZoning> {
  const end = Date.now() + 20_000;
  for (;;) {
    const r = (await get(`/api/studies/${id}/zoning`)).body as StudyZoning;
    if (r.status === 'ready' || r.status === 'failed' || Date.now() > end) return r;
    await new Promise((res) => setTimeout(res, 25));
  }
}

beforeAll(async () => {
  t = await createTestApp({ worker: true });
  await t.resetReference();
  await seedParcels(t.worker!, [AY96, AY97, ANNECY, RNU]);
  cookie = await signedIn(t);
}, 60_000);
afterAll(() => t.close());
beforeEach(async () => {
  down = [];
  fakeGpu();
  await t.pool.query('TRUNCATE studies CASCADE');
});
afterEach(() => vi.restoreAllMocks());

describe('analyse d’urbanisme', () => {
  it('donne la zone de chaque parcelle, le règlement, les prescriptions, servitudes et documents', async () => {
    const id = await create();
    expect((await get(`/api/studies/${id}/zoning`)).body).toMatchObject({ status: 'none', stale: false, result: null });

    expect((await post(`/api/studies/${id}/zoning`)).status).toBe(202);
    const z = await analyzed(id);
    expect(z).toMatchObject({ status: 'ready', stale: false, error: null });
    expect(z.progress.map((s) => s.state)).toEqual(['done', 'done', 'done', 'done', 'done', 'done']);
    const r = z.result!;
    expect(r.zones).toHaveLength(1);
    expect(r.zones[0]).toMatchObject({ label: 'UA', family: 'U', approvedAt: '01/01/2024', regulationUrl: 'https://exemple.test/reglement.pdf' });
    expect(r.parcels.map((p) => p.zones)).toMatchObject([{ status: 'ok' }, { status: 'ok' }]);
    const shares = r.parcels.flatMap((p) => (p.zones.status === 'ok' ? p.zones.data.map((s) => Math.round(s.share * 100)) : []));
    expect(shares).toEqual([100, 100]);
    expect(r.prescriptions).toMatchObject({ status: 'ok', data: [{ label: 'Emplacement réservé', code: '05' }] });
    expect(r.prescriptions.status === 'ok' && r.prescriptions.data[0]!.parcelIds.sort()).toEqual([AY96, AY97]);
    expect(r.servitudes).toMatchObject({ status: 'ok', data: [{ label: 'Abords de monument historique', code: 'AC1' }] });
    expect(r.documents).toMatchObject({ status: 'ok', data: [{ gpuDocId: 'abc123', url: 'https://www.geoportail-urbanisme.gouv.fr/document/abc123' }] });
    expect(r.communes).toMatchObject([{ code: '94046', rnu: { status: 'ok', data: false } }]);

    const study = (await get(`/api/studies/${id}`)).body as Study;
    expect(study.steps.find((s) => s.key === 'urbanism')).toMatchObject({ state: 'done' });
  });

  it('ne laisse pas la reprise d’un ancien job toucher une demande plus récente', async () => {
    fakeGpu();
    const id = await create();
    await post(`/api/studies/${id}/zoning`);
    const done = await analyzed(id);
    const { parcelsKey } = (await t.worker!.get(StudiesRepository).get(id))!;
    const old = new Date(Date.parse(done.requestedAt!) - 1000).toISOString();
    await expect(t.worker!.get(ZoningAnalyses).run({ studyId: id, parcelsKey, requestedAt: old })).resolves.toBe('stale');
    expect((await get(`/api/studies/${id}/zoning`)).body).toMatchObject({ status: 'ready', requestedAt: done.requestedAt });
  });

  it('fait lire les règles par le modèle configuré et ne garde que celles citées mot pour mot', async () => {
    const published = { libelle: 'UA', partition: 'DU_94046', gpu_doc_id: 'abc123', nomfic: 'reglement.pdf' };
    vi.spyOn(Gpu.prototype, 'features').mockImplementation(async (layer: GpuLayer) => (layer === 'zone-urba' ? [feature(published)] : []));
    vi.spyOn(RegulationPdf.prototype, 'pages').mockResolvedValue(['ZONE UA', 'La hauteur des constructions est limitée à 12 mètres.', 'ZONE UB']);
    vi.spyOn(RuleModel.prototype, 'name', 'get').mockReturnValue('essai');
    const propose = vi.spyOn(RuleModel.prototype, 'propose').mockResolvedValue([
      { theme: 'height', value: 12, unit: 'm', quote: 'La hauteur des constructions est limitée à 12 mètres.' },
      { theme: 'footprint', value: 40, unit: '%', quote: 'L’emprise au sol est limitée à 40 % du terrain.' },
    ]);
    const id = await create();
    await post(`/api/studies/${id}/zoning`);
    const found = await analyzed(id);
    expect(found.result!.zones[0]!.rules).toMatchObject({ model: 'essai', rejected: 1, items: [{ theme: 'height', value: 12, page: 2 }] });
    expect(found.progress.at(-1)).toMatchObject({ key: 'rules', state: 'done', detail: '1 règle(s) citée(s), 1 proposition(s) écartée(s) faute de citation exacte' });

    // Deux secteurs d'un même chapitre : chacun sa lecture. Un chapitre trop long est dit partiel.
    propose.mockClear();
    vi.spyOn(Gpu.prototype, 'features').mockImplementation(async (layer: GpuLayer) => (layer === 'zone-urba' ? [feature({ ...published, libelle: 'UAa' }), feature({ ...published, libelle: 'UAb' })] : []));
    vi.spyOn(RegulationPdf.prototype, 'pages').mockResolvedValue(['ZONE UA', ...Array.from({ length: 30 }, () => 'La hauteur des constructions est limitée à 12 mètres.')]);
    await post(`/api/studies/${id}/zoning`, { force: true });
    const long = await analyzed(id);
    expect(new Set(propose.mock.calls.map((c) => c[0]))).toEqual(new Set(['UAa', 'UAb']));
    expect(long.progress.at(-1)).toMatchObject({ state: 'partial' });

    propose.mockRejectedValue(new Error('HTTP 503'));
    await post(`/api/studies/${id}/zoning`, { force: true });
    const failed = await analyzed(id);
    expect(failed.result!.zones[0]!.rules).toBeNull();
    expect(failed.progress.at(-1)).toMatchObject({ state: 'unavailable', detail: 'Le modèle de langage n’a pas répondu' });
  });

  it('repère la page du chapitre de la zone dans le règlement, ou dit qu’il n’a pas pu être lu', async () => {
    const published = { libelle: 'UAa', partition: 'DU_94046', gpu_doc_id: 'abc123', nomfic: 'reglement.pdf' };
    vi.spyOn(Gpu.prototype, 'features').mockImplementation(async (layer: GpuLayer) => (layer === 'zone-urba' ? [feature(published)] : []));
    const url = 'https://data.geopf.fr/annexes/gpu/documents/DU_94046/abc123/reglement.pdf';
    const pages = vi.spyOn(RegulationPdf.prototype, 'pages').mockResolvedValue(['Sommaire', '5.2. ZONE URBAINE « UA »']);
    const id = await create();
    await post(`/api/studies/${id}/zoning`);
    const found = await analyzed(id);
    expect(found.result!.zones[0]!.regulationChapter).toEqual({ url, page: 2 });
    expect(found.progress[5]).toMatchObject({ state: 'done', detail: '1 zone(s) sur 1 repérée(s) dans le règlement' });
    expect(pages).toHaveBeenCalledExactlyOnceWith(url);

    pages.mockRejectedValue(new Error('HTTP 503'));
    await post(`/api/studies/${id}/zoning`, { force: true });
    const failed = await analyzed(id);
    expect(failed.status).toBe('ready');
    expect(failed.result!.zones[0]!.regulationChapter).toBeUndefined();
    expect(failed.progress[5]).toMatchObject({ state: 'unavailable', detail: 'Le règlement écrit n’a pas pu être lu' });

    // Deux règlements, un seul lisible : la zone trouvée reste, et la panne de l'autre se voit.
    vi.spyOn(Gpu.prototype, 'features').mockImplementation(async (layer: GpuLayer) => (layer === 'zone-urba' ? [feature(published), feature({ ...published, libelle: 'UB', nomfic: 'autre.pdf' })] : []));
    pages.mockImplementation(async (file) => {
      if (file.endsWith('autre.pdf')) throw new Error('HTTP 503');
      return ['ZONE UA'];
    });
    await post(`/api/studies/${id}/zoning`, { force: true });
    expect((await analyzed(id)).progress[5]).toMatchObject({ state: 'partial', detail: '1 zone(s) sur 2 repérée(s) dans le règlement ; 1 règlement(s) non lu(s)' });
  });

  it('dit « indisponible » quand le GPU ne répond pas, sans conclure à l’absence de règle', async () => {
    down = ['zone-urba', 'prescription-surf'];
    const id = await create();
    await post(`/api/studies/${id}/zoning`);
    const z = await analyzed(id);
    expect(z.status).toBe('ready');
    expect(z.result!.zones).toEqual([]);
    expect(z.result!.parcels.map((p) => p.zones.status)).toEqual(['unavailable', 'unavailable']);
    expect(z.result!.prescriptions.status).toBe('unavailable');
    expect(z.result!.servitudes.status).toBe('ok');
    expect(z.progress.map((s) => s.state)).toEqual(['unavailable', 'unavailable', 'done', 'done', 'done', 'done']);
  });

  it('ne garde que ce qui mord sur la parcelle et nomme les objets sans libellé', async () => {
    const line = { type: 'LineString', coordinates: [[2.3, 48.7], [2.6, 48.9]] };
    vi.spyOn(Gpu.prototype, 'features').mockImplementation(async (layer: GpuLayer) => {
      if (layer === 'zone-urba') return [feature({}), feature({ libelle: 'vide' }, null)];
      if (layer === 'prescription-lin') return [feature({}, line)];
      if (layer === 'assiette-sup-l') return [feature({}, line)];
      if (layer === 'document') return [feature({}), feature({ id: 'x' }, box(3, 4))];
      return [];
    });
    vi.spyOn(Gpu.prototype, 'isRnu').mockResolvedValue(null);
    const id = await create();
    await post(`/api/studies/${id}/zoning`);
    const r = (await analyzed(id)).result!;
    expect(r.zones[0]).toMatchObject({ label: 'Zone sans nom', family: null, regulationUrl: null, documentId: null });
    expect(r.documents).toMatchObject({ status: 'ok', data: [] });
    expect(r.communes[0]!.rnu.status).toBe('unavailable');
  });

  it('tient pour indisponible une réponse entièrement sans géométrie', async () => {
    vi.spyOn(Gpu.prototype, 'features').mockImplementation(async (layer: GpuLayer) =>
      layer === 'zone-urba' || layer === 'prescription-surf' ? [feature({ libelle: 'vide' }, null)] : [],
    );
    const id = await create();
    await post(`/api/studies/${id}/zoning`);
    const r = (await analyzed(id)).result!;
    expect(r.parcels.map((p) => p.zones.status)).toEqual(['unavailable', 'unavailable']);
    expect(r.prescriptions.status).toBe('unavailable');
    expect(r.servitudes.status).toBe('ok');
  });

  it('dit la vérification du RNU partielle quand une des communes ne répond pas', async () => {
    vi.spyOn(Gpu.prototype, 'features').mockResolvedValue([]);
    vi.spyOn(Gpu.prototype, 'isRnu').mockImplementation(async (code) => (code === '94046' ? false : null));
    const parcel = (id: string, communeCode: string) => ({ id, communeCode, section: 'AY', number: '1', area: 100, geometry: box(2.3, 2.6) });
    let last: AnalysisStep[] = [];
    await t.worker!.get(ZoningAnalyzer).analyze([parcel(AY96, '94046'), parcel(ANNECY, '74010')] as never, async (steps) => void (last = steps));
    expect(last[4]).toMatchObject({ state: 'partial', detail: 'Commune(s) dotée(s) d’un document ; 1 commune(s) sans réponse' });
  });

  it('dit une partie seulement quand une parcelle reste sans réponse, et signale la commune au RNU', async () => {
    let calls = 0;
    vi.spyOn(Gpu.prototype, 'features').mockImplementation(async (layer: GpuLayer) => {
      if (layer === 'zone-urba' && calls++ === 0) throw 'coupure';
      return [];
    });
    vi.spyOn(Gpu.prototype, 'isRnu').mockResolvedValue(true);
    const id = await create();
    await post(`/api/studies/${id}/zoning`);
    const z = await analyzed(id);
    expect(z.progress[0]).toMatchObject({ state: 'partial', detail: 'Aucune zone publiée sur ces parcelles ; 1 parcelle(s) sans réponse' });
    expect(z.progress[4]!.detail).toBe('Au règlement national : Maisons-Alfort');
  });

  it('enregistre l’échec, ignore une demande pour d’anciennes parcelles et se périme quand elles changent', async () => {
    const id = await create();
    const runner = t.worker!.get(ZoningAnalyses);
    await expect(runner.run({ studyId: id, parcelsKey: 'ancienne' }, true)).resolves.toBe('stale');

    // La demande est notée sans job : le test joue lui-même la dernière tentative.
    const service = t.worker!.get(ZoningService);
    await service.request({ userId: null, origin: 'cli' }, id, {}, { worker: false });
    vi.spyOn(t.worker!.get(ZoningAnalyzer), 'analyze').mockRejectedValueOnce(new Error('panne'));
    await expect(runner.run({ studyId: id, parcelsKey: await service.key(id) }, true)).rejects.toThrow('panne');
    expect((await get(`/api/studies/${id}/zoning`)).body).toMatchObject({ status: 'failed', error: 'L’analyse d’urbanisme a échoué. Relancez-la dans un instant.' });

    await post(`/api/studies/${id}/zoning`, { force: true });
    expect((await analyzed(id)).status).toBe('ready');
    expect((await http().delete(`/api/studies/${id}/parcels/${AY97}`).set('Cookie', cookie)).status).toBe(200);
    expect((await get(`/api/studies/${id}/zoning`)).body).toMatchObject({ stale: true });
    // Redemandée pour les nouvelles parcelles : l'ancien résultat ne passe pas pour le leur.
    await service.request({ userId: null, origin: 'cli' }, id, {}, { worker: false });
    expect((await get(`/api/studies/${id}/zoning`)).body).toMatchObject({ status: 'queued', stale: false, result: null });
  });

  it('ferme une demande dont les parcelles ont changé avant le calcul', async () => {
    const id = await create();
    const service = t.worker!.get(ZoningService);
    await service.request({ userId: null, origin: 'cli' }, id, {}, { worker: false });
    const asked = await service.key(id);
    expect((await http().delete(`/api/studies/${id}/parcels/${AY97}`).set('Cookie', cookie)).status).toBe(200);
    await expect(t.worker!.get(ZoningAnalyses).run({ studyId: id, parcelsKey: asked }, true)).resolves.toBe('stale');
    expect((await get(`/api/studies/${id}/zoning`)).body).toMatchObject({ status: 'failed', stale: true, error: 'Les parcelles ont changé avant le calcul. Relancez l’analyse.' });
    await post(`/api/studies/${id}/zoning`);
    expect((await analyzed(id)).status).toBe('ready');
  });

  it('abandonne si une parcelle disparaît entre la lecture de l’étude et celle des parcelles', async () => {
    const id = await create();
    const service = t.worker!.get(ZoningService);
    await service.request({ userId: null, origin: 'cli' }, id, {}, { worker: false });
    const asked = await service.key(id);
    const studies = t.worker!.get(StudiesRepository);
    const all = await studies.parcels(id);
    vi.spyOn(studies, 'parcels').mockResolvedValueOnce(all.slice(1));
    await expect(t.worker!.get(ZoningAnalyses).run({ studyId: id, parcelsKey: asked }, true)).resolves.toBe('stale');
    expect((await get(`/api/studies/${id}/zoning`)).body).toMatchObject({ status: 'failed', error: 'Les parcelles ont changé avant le calcul. Relancez l’analyse.' });
  });

  it('n’écrase pas un calcul récent avec un plus ancien qui finit après lui', async () => {
    const id = await create();
    const service = t.worker!.get(ZoningService);
    await service.request({ userId: null, origin: 'cli' }, id, {}, { worker: false });
    const job = { studyId: id, parcelsKey: await service.key(id) };
    const runner = t.worker!.get(ZoningAnalyses);
    const analyzer = t.worker!.get(ZoningAnalyzer);
    const real = analyzer.analyze.bind(analyzer);
    let release = () => {};
    const held = new Promise<void>((res) => (release = res));
    let started = () => {};
    const running = new Promise<void>((res) => (started = res));
    vi.spyOn(analyzer, 'analyze').mockImplementationOnce(async (parcels) => {
      started();
      await held;
      return real(parcels);
    });
    const older = runner.run(job, true);
    await running;
    await service.request({ userId: null, origin: 'cli' }, id, { force: true }, { worker: false });
    await expect(runner.run(job, true)).resolves.toBe('done');
    const kept = (await get(`/api/studies/${id}/zoning`)).body as StudyZoning;
    release();
    await expect(older).resolves.toBe('stale');
    expect((await get(`/api/studies/${id}/zoning`)).body).toMatchObject({ status: 'ready', computedAt: kept.computedAt });
  });

  it('refuse sans session et pour une étude inconnue', async () => {
    const unknown = '01900000-0000-7000-8000-00000000ffff';
    expect((await http().get(`/api/studies/${unknown}/zoning`)).status).toBe(401);
    expect((await get(`/api/studies/${unknown}/zoning`)).status).toBe(404);
    expect((await get('/api/studies/pas-un-uuid/zoning')).status).toBe(400);
  });

  it('se pilote en ligne de commande', async () => {
    const id = await create();
    const output: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...m: unknown[]) => void output.push(m.join(' ')));
    const run = async (...args: string[]) => {
      output.length = 0;
      const cli = await CommandTestFactory.createTestingCommand({ imports: [CliModule.forConfig(t.config)] }).compile();
      await CommandTestFactory.run(cli, args);
      await cli.close();
      return output.join('\n');
    };
    expect(await run('zoning:show', id)).toBe('Urbanisme : jamais demandée');
    const done = await run('zoning:analyze', id, '--inline');
    expect(done).toContain('Zone UA (zone urbaine)');
    expect(done).toContain('règlement : https://exemple.test/reglement.pdf');
    expect(done).toContain('[AC1] Abords de monument historique (2 parcelle(s))');
    expect(done).toContain('Document MAISONS-ALFORT (PLU)');
  });
});

describe('communes de référence, réponses enregistrées du Géoportail de l’urbanisme', () => {
  async function real(parcelIds: string[], chapters = 'unavailable') {
    vi.restoreAllMocks();
    const id = await create(parcelIds);
    await post(`/api/studies/${id}/zoning`);
    const z = await analyzed(id);
    expect(z.progress.map((s) => s.state)).toEqual(['done', 'done', 'done', 'done', 'done', chapters]);
    return z.result!;
  }

  it('Maisons-Alfort AY96 + AY97 : zone UA du PLUi, règlement nommé, servitudes', async () => {
    const r = await real([AY96, AY97]);
    expect(r.zones).toMatchObject([
      {
        label: 'UA',
        family: 'U',
        approvedAt: '12/12/2023',
        regulationUrl: 'https://data.geopf.fr/annexes/gpu/documents/DU_200057941/1989b25c9689a63beb7b9b0f06a78b9b/200057941_reglement_20261015.pdf',
        regulationFile: '200057941_reglement_20261015.pdf',
        documentPageUrl: 'https://www.geoportail-urbanisme.gouv.fr/document/1989b25c9689a63beb7b9b0f06a78b9b',
      },
    ]);
    expect(r.servitudes.status === 'ok' && r.servitudes.data.map((s) => [s.code, s.label])).toEqual([
      ['AC1', 'Château du Réghat (ancien)'],
      ['PM1', 'PPRi de la Seine et de la Marne dans le département du Val-de-Marne'],
    ]);
    expect(r.prescriptions.status === 'ok' && r.prescriptions.data).toHaveLength(3);
    expect(r.documents).toMatchObject({ status: 'ok', data: [{ type: 'PLUi', title: 'PLUI PARIS-EST-MARNE ET BOIS' }] });
  });

  it('Annecy : zone Uac2 avec le lien du règlement', async () => {
    const r = await real([ANNECY]);
    expect(r.zones).toMatchObject([{ label: 'Uac2', regulationUrl: 'https://plui-hmb-approuve-ga.grandannecy.fr/' }]);
  });

  it('Beaumont-Village : règlement national d’urbanisme, aucune zone, une servitude', async () => {
    // Aucune zone, donc aucun règlement à lire ; ailleurs, le PDF (plus de 20 Mo) n'est pas enregistré.
    const r = await real([RNU], 'done');
    expect(r.communes).toMatchObject([{ name: 'Beaumont-Village', rnu: { status: 'ok', data: true } }]);
    expect(r.zones).toEqual([]);
    expect(r.servitudes).toMatchObject({ status: 'ok', data: [{ code: 'I7' }] });
  });
});
