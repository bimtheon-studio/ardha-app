// Page Rapport d'une étude (F-08) contre une fausse API.
import type { MarketResult, RisksResult, StudyReport, ZoningResult } from '@contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { analysesToRun } from '@/studies/report-api';
import { alice, fakeApi, renderAt } from '@/test/helpers';

afterEach(() => vi.unstubAllGlobals());

const ID = '01a0f885-0000-7000-8000-000000000003';
const ok = <T,>(data: T) => ({ status: 'ok' as const, data });
const off = { status: 'unavailable' as const, error: 'HTTP 503' };

const study: StudyReport['study'] = {
  id: ID,
  name: 'Terrain d’essai',
  communeCode: '94046',
  communeName: 'Maisons-Alfort',
  addressLabel: null,
  parcelCount: 1,
  contenance: 800,
  area: 800,
  thumbnailUrl: null,
  createdAt: '2026-10-01T10:00:00Z',
  updatedAt: '2026-10-01T10:00:00Z',
  deletedAt: null,
  purgeAt: null,
  marketRadiusM: 500,
  parcels: [
    {
      id: '94046000AY0096',
      communeCode: '94046',
      prefix: '000',
      section: 'AY',
      number: '0096',
      label: 'AY 96',
      contenance: 800,
      area: 800,
      version: '2026-09-01',
      geometry: { type: 'MultiPolygon', coordinates: [[[[2.4, 48.85], [2.4005, 48.85], [2.4005, 48.8502], [2.4, 48.8502], [2.4, 48.85]]]] },
    },
  ],
  address: null,
  addresses: [],
  chosenAddressId: null,
  nameIsProvisional: false,
  addressPending: false,
  thumbnailPending: false,
  steps: [],
};

const analysis = { status: 'ready' as const, stale: false, requestedAt: '2026-10-01T10:00:00Z', computedAt: '2026-10-01T10:00:05Z', error: null, progress: [], sources: [] };

const zoningResult: ZoningResult = {
  version: 1,
  communes: [{ code: '94046', name: 'Maisons-Alfort', rnu: ok(true) }],
  parcels: [],
  zones: [
    {
      key: 'd|UA', label: 'UA', longLabel: 'Centre ancien', family: 'U', typeCode: 'U', documentId: 'd', approvedAt: '01/01/2024', regulationUrl: 'https://exemple.test/reglement.pdf', regulationFile: null, documentPageUrl: null, areaM2: 800,
      rules: { model: 'essai', url: 'https://exemple.test/reglement.pdf', rejected: 0, items: [{ theme: 'height', value: 12, unit: 'm', quote: 'La hauteur est limitée à 12 mètres.', page: 42 }] },
    },
  ],
  documents: ok([]),
  prescriptions: ok([]),
  servitudes: off,
};

const risksResult = {
  version: 3,
  communes: [{ code: '94046', name: 'Maisons-Alfort', asOf: null, radon: ok(1), seismic: ok(1), hazards: ok([]), plans: ok([]), catnat: off }],
  parcels: [{ id: '94046000AY0096', label: 'AY 96', point: [2.4, 48.85], clay: off, flood: ok({ hazard: null, scenarios: [], reference: null }), elevation: ok({ min: 30, max: 31, mean: 30.5, range: 1, points: 9 }), floodLevel: null }],
  center: [2.4, 48.85],
  radii: { nearbyM: 500, hydrantsM: 400 },
  cavities: off,
  installations: off,
  pollutedSites: off,
  hydrants: off,
} as unknown as RisksResult;

const marketResult = {
  version: 1,
  radiusM: 500,
  center: [2.4, 48.85],
  covered: true,
  dvf: ok({
    departments: [],
    from: '2024-01-01',
    saleCount: 60,
    comparableCount: 40,
    history: { year: [], quarter: [] },
    communes: [],
    horizon: '2026-06-30',
    indicators: [
      { category: 'apartment', segment: 'existing', current: { count: 40, median: 5200, p25: 4600, p75: 5900 }, previous: null, trendPct: null, lowSample: false },
      { category: 'house', segment: 'existing', current: null, previous: null, trendPct: null, lowSample: true },
    ],
  }),
  newBuild: off,
  permits: off,
  indices: off,
} as unknown as MarketResult;

const inputs = {
  maxHeight: 9, setbackStreet: 0, setbackSide: 0, setbackRear: 3, footprintRatio: 0.5, maxDepth: null, streetEdges: null, habitableRatio: 0.82, salePriceInclVat: 6000,
  salesVatRate: 0.2, buildCostPerM2: 2000, feesRate: 0.12, marketingRate: 0.04, financingRate: 0.05, acquisitionRate: 0.075, otherCosts: 0, landPrice: 300_000, targetMarginRate: 0.1,
};

const full: StudyReport = {
  study,
  zoning: { ...analysis, result: zoningResult },
  risks: { ...analysis, result: risksResult, partial: null, axes: [{ key: 'flood', label: 'Inondation', state: 'Hors zone', severity: 'none', detail: null }], surcharges: null },
  market: { ...analysis, radiusM: 500, newerData: false, result: marketResult },
  feasibility: { inputs, savedAt: '2026-10-01T11:00:00Z', stale: false },
  gaps: [{ section: 'risks', kind: 'retry', text: 'Argiles : source sans réponse (AY 96).' }],
};

const none = { ...analysis, status: 'none' as const, computedAt: null, result: null };
const empty: StudyReport = {
  study,
  zoning: none,
  risks: { ...none, partial: null, axes: null, surcharges: null },
  market: { ...none, radiusM: 500, newerData: false },
  feasibility: { inputs: null, savedAt: null, stale: false },
  gaps: [
    { section: 'urbanism', kind: 'todo', text: 'Urbanisme : analyse pas encore faite.' },
    { section: 'market', kind: 'todo', text: 'Prix du marché : analyse pas encore faite.' },
    { section: 'feasibility', kind: 'manual', text: 'Faisabilité : aucune hypothèse saisie.' },
  ],
};

const api = (first: StudyReport, extra = {}) => fakeApi({ 'GET /api/auth/me': { status: 200, body: alice }, [`GET /api/studies/${ID}/report`]: { status: 200, body: first }, ...extra });

describe('page Rapport', () => {
  it('rassemble terrain, urbanisme, risques, prix et faisabilité, et dit ce qui manque', async () => {
    api(full);
    const user = userEvent.setup();
    renderAt(`/studies/${ID}/report`);
    const urbanism = await screen.findByRole('region', { name: 'Urbanisme' });
    expect(urbanism.textContent).toContain('Zone UA');
    expect(urbanism.textContent).toContain('lue par IA, à vérifier');
    expect(urbanism.textContent).toContain('règlement national d’urbanisme');
    expect(urbanism.textContent).toContain('non disponible');
    const risks = screen.getByRole('region', { name: 'Risques' });
    expect(within(risks).getByRole('note').textContent).toContain('Argiles : source sans réponse');
    expect(risks.textContent).toContain('non disponible');
    expect(screen.getByRole('region', { name: 'Prix du marché' }).textContent).toContain('aucune vente sur 12 mois');
    const feasibility = screen.getByRole('region', { name: 'Faisabilité' });
    expect(feasibility.textContent).toContain('Prix de terrain maximal');
    await user.click(screen.getByLabelText('Montrer le bilan financier'));
    expect(feasibility.textContent).not.toContain('Prix de terrain maximal');
    expect(feasibility.textContent).toContain('Surface de plancher');
  });

  it('télécharge le PDF fabriqué par le serveur, sans le bilan si on l’a masqué, et dit s’il échoue', async () => {
    api(full);
    const answers = fetch;
    const asked: string[] = [];
    let ok = true;
    let disposition = "attachment; filename=\"x.pdf\"; filename*=UTF-8''Rapport%20-%20essai.pdf";
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.includes('report.pdf')) return answers(input, init);
      asked.push(url);
      return Promise.resolve(
        ok
          ? new Response('%PDF', { headers: { 'Content-Disposition': disposition } })
          : new Response(JSON.stringify({ message: 'Le PDF n’a pas pu être fabriqué.' }), { status: 503 }),
      );
    });
    URL.createObjectURL = vi.fn(() => 'blob:pdf');
    URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    const user = userEvent.setup();
    renderAt(`/studies/${ID}/report`);
    const button = await screen.findByRole('button', { name: 'Télécharger le PDF' });
    await user.click(button);
    await waitFor(() => expect(names).toEqual(['Rapport - essai.pdf']));
    disposition = 'attachment; filename="Rapport - simple.pdf"';
    await user.click(button);
    await waitFor(() => expect(names).toHaveLength(2));
    disposition = '';
    await user.click(button);
    await waitFor(() => expect(names.slice(1)).toEqual(['Rapport - simple.pdf', 'Rapport.pdf']));
    await user.click(screen.getByLabelText('Montrer le bilan financier'));
    ok = false;
    await user.click(button);
    expect((await screen.findByRole('alert')).textContent).toContain('n’a pas pu être fabriqué');
    expect(asked.map((u) => u.split('?')[1])).toEqual(['balance=1', 'balance=1', 'balance=1', 'balance=0']);
    click.mockRestore();
  });

  it('écrit les cas moins courants sans les embellir : valeurs absentes, classes de crue, ventes rares', async () => {
    const zone = zoningResult.zones[0]!;
    const commune = risksResult.communes[0]!;
    const parcel = risksResult.parcels[0]!;
    api({
      ...full,
      study: {
        ...study,
        communeName: null,
        address: { id: 'a', label: '2 Rue Pasteur', name: '2 Rue Pasteur', street: 'Rue Pasteur', context: '94', kind: 'housenumber', lon: 2.4, lat: 48.85, communeCode: '94046', city: 'Maisons-Alfort', postcode: null, score: 1 },
        parcels: [{ ...study.parcels[0]!, contenance: null }],
      },
      zoning: {
        ...full.zoning,
        result: {
          ...zoningResult,
          communes: [{ code: '94046', name: null, rnu: ok(false) }],
          zones: [
            { ...zone, family: null, longLabel: null, rules: { ...zone.rules!, items: [{ theme: 'height', value: null, unit: null, quote: 'Voir le plan.', page: 3 }] }, regulationUrl: null, documentPageUrl: 'https://exemple.test/document', approvedAt: null },
            { ...zone, key: 'd|N', label: 'N', rules: null, regulationUrl: null, documentPageUrl: null },
          ],
          prescriptions: ok([{ key: 'p', label: 'Emplacement réservé', text: null, code: null, url: null, parcelIds: [] }]),
          servitudes: ok([]),
        },
      },
      risks: {
        ...full.risks,
        axes: [{ key: 'radon', label: 'Radon', state: 'Faible', severity: 'low', detail: 'catégorie 1' }],
        result: {
          ...risksResult,
          communes: [{ ...commune, name: null, plans: ok([{ id: 'x', kind: 'PPRN', label: 'PPRi de la Seine', model: null, modifiedAt: null, flood: true, zones: [], url: 'https://exemple.test', state: null, approvedAt: null, prescribedAt: null, hazards: [], prefectureUrl: null }]) }],
          parcels: [
            { ...parcel, clay: ok('fort'), flood: ok({ hazard: 'moyen', scenarios: [{ type: '01', scenario: '02MOY', heightMin: 1, heightMax: 2 }], reference: null }), elevation: ok(null) },
          ],
        },
      },
      market: {
        ...full.market,
        result: {
          ...marketResult,
          dvf: ok({
            ...(marketResult.dvf as { data: object }).data,
            horizon: null,
            indicators: [
              { category: 'land', segment: 'existing', current: { count: 3, median: 900, p25: 700, p75: 1200 }, previous: null, trendPct: null, lowSample: true },
              { category: 'land', segment: 'new', current: null, previous: null, trendPct: null, lowSample: true },
              { category: 'apartment', segment: 'new', current: { count: 30, median: 6500, p25: 6000, p75: 7000 }, previous: null, trendPct: null, lowSample: false },
            ],
          }) as MarketResult['dvf'],
        },
      },
      feasibility: { inputs: { ...inputs, footprintRatio: null, salePriceInclVat: 0, maxHeight: 3 }, savedAt: null, stale: false },
      gaps: [],
    });
    renderAt(`/studies/${ID}/report`);
    const land = await screen.findByRole('region', { name: 'Le terrain' });
    expect(land.textContent).toContain('2 Rue Pasteur');
    expect(land.textContent).toContain('—');
    const urbanism = screen.getByRole('region', { name: 'Urbanisme' });
    expect(urbanism.textContent).toContain('aucune publiée');
    expect(urbanism.textContent).toContain('Emplacement réservé');
    const risks = screen.getByRole('region', { name: 'Risques' });
    expect(risks.textContent).toContain('catégorie 1');
    expect(risks.textContent).toContain('aléa moyen');
    expect(risks.textContent).toContain('PPRi de la Seine');
    const market = screen.getByRole('region', { name: 'Prix du marché' });
    expect(market.textContent).toContain('(peu)');
    expect(market.textContent).toContain('neuf (VEFA)');
    const feasibility = screen.getByRole('region', { name: 'Faisabilité' });
    expect(feasibility.textContent).toContain('non limitée');
    expect(feasibility.textContent).toContain('1 niveau de 3 m');
    expect(screen.queryByRole('region', { name: 'Avant de remettre ce rapport' })).toBeNull();
  });

  it('prix sans réponse, calcul en cours, étude à la corbeille : rien à lancer ni à télécharger trop tôt', async () => {
    api({
      ...full,
      study: { ...study, deletedAt: '2026-10-02T10:00:00Z' },
      market: { ...full.market, result: { ...marketResult, dvf: off } },
      gaps: [{ section: 'urbanism', kind: 'computing', text: 'Urbanisme : calcul en cours.' }],
    });
    renderAt(`/studies/${ID}/report`);
    expect(await screen.findByRole('button', { name: /Télécharger/ })).toBeDisabled();
    expect(screen.getByRole('status').textContent).toContain('Calcul en cours');
    expect(screen.queryByRole('button', { name: 'Lancer les analyses incomplètes' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Prix du marché' }).textContent).not.toContain('Médiane');
  });

  it('dit quand une analyse ne peut pas être lancée', async () => {
    const refused = { status: 500, body: { message: 'La file ne répond pas.' } };
    api(empty, { [`POST /api/studies/${ID}/zoning`]: refused, [`POST /api/studies/${ID}/market`]: refused });
    const user = userEvent.setup();
    renderAt(`/studies/${ID}/report`);
    await user.click(await screen.findByRole('button', { name: 'Lancer les analyses incomplètes' }));
    expect((await screen.findByRole('alert')).textContent).toContain('La file ne répond pas.');
  });

  it('lance les analyses qui manquent, sans rien inventer en attendant', async () => {
    const calls = api(empty, {
      [`POST /api/studies/${ID}/zoning`]: { status: 202, body: { ...none, status: 'queued' } },
      [`POST /api/studies/${ID}/market`]: { status: 202, body: { ...none, status: 'queued', radiusM: 500, newerData: false } },
    });
    const user = userEvent.setup();
    renderAt(`/studies/${ID}/report`);
    expect((await screen.findByRole('region', { name: 'Faisabilité' })).textContent).toContain('aucune hypothèse saisie');
    expect(screen.queryByText('Zone UA')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Lancer les analyses incomplètes' }));
    await waitFor(() => expect(calls.filter((c) => c.key.startsWith('POST')).map((c) => c.body)).toEqual([{ force: false }, { force: false }]));
  });

  it('force la relance d’une source muette, et attend la fin d’un calcul', async () => {
    const calls = api(full, { [`POST /api/studies/${ID}/risks`]: { status: 202, body: full.risks } });
    const user = userEvent.setup();
    renderAt(`/studies/${ID}/report`);
    await user.click(await screen.findByRole('button', { name: 'Lancer les analyses incomplètes' }));
    await waitFor(() => expect(calls.find((c) => c.key === `POST /api/studies/${ID}/risks`)?.body).toEqual({ force: true }));

    expect([...analysesToRun([...full.gaps, { section: 'urbanism', kind: 'todo', text: 'x' }, { section: 'market', kind: 'computing', text: 'y' }])]).toEqual([
      ['risks', true],
      ['urbanism', false],
    ]);
  });

  it('dit quand l’étude n’existe pas', async () => {
    api(empty, { [`GET /api/studies/${ID}/report`]: { status: 404, body: { message: 'Étude introuvable.' } } });
    renderAt(`/studies/${ID}/report`);
    expect((await screen.findByRole('alert')).textContent).toContain('introuvable');
  });
});
