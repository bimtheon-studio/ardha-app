// Analyse d'urbanisme d'une étude (F-03, première tranche), par le worker : pour chaque parcelle, les
// zones du document en vigueur et la part qu'elles couvrent, puis les prescriptions et servitudes qui
// la touchent, les documents et le RNU. Une source muette rend sa partie « indisponible » : on ne
// conclut jamais à l'absence de règle sur une panne (DT-34).
import { Injectable, Logger } from '@nestjs/common';

import { type AnalysisStep, ZONING_VERSION, type ZoningConstraint, type ZoningResult, type ZoningZone } from '../contracts/index.ts';
import { bboxOf, chapterChunks, chapterFor, MAX_CHAPTER_PAGES, formatGpuDate, parcelLabel, type ZoneChapter, zoneChapters, verifyRules, type VerifiedRule, zoneFamily, zoneShares } from '../domain/index.ts';
import { CommunesRepository } from '../geo/communes.repository.ts';
import { OverlayRepository } from '../geo/overlay.repository.ts';
import { Gpu, type GpuFeature, type GpuLayer, text } from '../sources/gpu.ts';
import { RegulationPdf } from '../sources/regulation.ts';
import { RuleModel } from '../sources/rule-model.ts';
import type { StudyParcelRecord } from '../studies/studies.repository.ts';
import { AnalysisProgress } from './analysis-progress.ts';

type Known<T> = { status: 'ok'; data: T } | { status: 'unavailable'; error: string };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const PARCELS_AT_ONCE = 4;
/** Surface commune en dessous de laquelle une prescription surfacique ne fait que border la parcelle. */
const MIN_CONSTRAINT_M2 = 1;

export const ZONING_STEPS = [
  { key: 'zones', label: 'Zones du document d’urbanisme (Géoportail de l’urbanisme)' },
  { key: 'prescriptions', label: 'Prescriptions du document' },
  { key: 'servitudes', label: 'Servitudes d’utilité publique' },
  { key: 'documents', label: 'Documents applicables' },
  { key: 'communes', label: 'Règlement national d’urbanisme' },
  { key: 'chapters', label: 'Chapitre du règlement pour chaque zone' },
] as const;

const RULES_STEP = { key: 'rules', label: 'Règles de chaque zone, avec citation vérifiée' } as const;

/** Page du document sur le Géoportail de l'urbanisme. */
export const documentUrl = (gpuDocId: string) => `https://www.geoportail-urbanisme.gouv.fr/document/${encodeURIComponent(gpuDocId)}`;

/**
 * Lien du règlement écrit : celui que publie le GPU, sinon le fichier qu'il nomme, servi par la
 * Géoplateforme sous la partition et le document (vérifié sur Maisons-Alfort, Tours et Annecy).
 */
export function regulationUrl(p: Record<string, unknown>): string | null {
  const published = text(p, 'urlfic');
  if (published && /^https?:\/\//.test(published)) return published;
  return annexUrl(p);
}

/** Le fichier du règlement tel que la Géoplateforme le sert : la seule adresse que le worker lit. */
export function annexUrl(p: Record<string, unknown>): string | null {
  const parts = [text(p, 'partition'), text(p, 'gpu_doc_id'), text(p, 'nomfic')];
  if (!parts.every((v): v is string => v !== null) || !/\.pdf$/i.test(parts[2]!)) return null;
  return `https://data.geopf.fr/annexes/gpu/documents/${parts.map(encodeURIComponent).join('/')}`;
}

async function inGroups<T, R>(items: readonly T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

interface Hit {
  parcel: StudyParcelRecord;
  feature: GpuFeature;
  intersects: boolean;
  areaM2: number;
}

@Injectable()
export class ZoningAnalyzer {
  private readonly logger = new Logger('ZoningAnalyzer');

  constructor(
    private readonly gpu: Gpu,
    private readonly overlay: OverlayRepository,
    private readonly communes: CommunesRepository,
    private readonly regulations: RegulationPdf,
    private readonly model: RuleModel,
  ) {}

  /** Renseigne la page du chapitre de chaque zone ; un règlement n'est lu qu'une fois. */
  private async locate(zones: readonly ZoningZone[], files: ReadonlyMap<string, string>) {
    const read = new Map<string, Known<{ pages: string[]; chapters: ZoneChapter[] }>>();
    let located = 0;
    for (const zone of zones) {
      const url = files.get(zone.key);
      if (!url) continue;
      const file =
        read.get(url) ??
        (await this.known(`Règlement ${url}`, async () => {
          const pages = await this.regulations.pages(url);
          return { pages, chapters: zoneChapters(pages) };
        }));
      read.set(url, file);
      if (file.status !== 'ok') continue;
      const chapter = chapterFor(zone.label, file.data.chapters);
      zone.regulationChapter = chapter && { url, page: chapter.page };
      if (chapter) located += 1;
    }
    return { located, unread: [...read.values()].filter((c) => c.status !== 'ok').length, read };
  }

  /** Fait lire au modèle le chapitre de chaque zone située ; ne garde que les règles citées mot pour mot. */
  private async readRules(zones: readonly ZoningZone[], read: Awaited<ReturnType<ZoningAnalyzer['locate']>>['read']) {
    const done = new Map<string, ZoningZone['rules']>();
    let failed = 0;
    let truncated = false;
    for (const zone of zones) {
      const at = zone.regulationChapter;
      const file = at && read.get(at.url);
      if (!at || file?.status !== 'ok') continue;
      // Le libellé est dans la demande au modèle : deux secteurs d'un même chapitre se lisent à part.
      const id = `${at.url}#${at.page}#${zone.label}`;
      if (!done.has(id)) {
        const next = file.data.chapters.map((c) => c.page).filter((p) => p > at.page);
        const items: VerifiedRule[] = [];
        let rejected = 0;
        let answered = 0;
        const end = next.length ? Math.min(...next) : null;
        truncated ||= (end ?? file.data.pages.length + 1) - at.page > MAX_CHAPTER_PAGES;
        for (const chunk of chapterChunks(file.data.pages, at.page, end)) {
          const proposed = await this.known(`Règles ${zone.label}`, () => this.model.propose(zone.label, chunk.pages.map((p) => p.text).join('\n')));
          if (proposed.status !== 'ok') {
            failed += 1;
            continue;
          }
          answered += 1;
          const verified = verifyRules(proposed.data, chunk.pages);
          items.push(...verified.rules);
          rejected += verified.rejected;
        }
        done.set(id, answered ? { model: this.model.name!, url: at.url, rejected, items } : null);
      }
      zone.rules = done.get(id);
    }
    const all = [...done.values()].flatMap((r) => (r ? [r] : []));
    return { kept: all.reduce((n, r) => n + r.items.length, 0), rejected: all.reduce((n, r) => n + r.rejected, 0), failed, truncated };
  }

  private async known<T>(what: string, fn: () => Promise<T>): Promise<Known<T>> {
    try {
      return { status: 'ok', data: await fn() };
    } catch (error) {
      this.logger.warn(`${what} : ${message(error)}`);
      return { status: 'unavailable', error: message(error) };
    }
  }

  /** Objets d'une couche qui touchent chaque parcelle, avec la surface commune. */
  private async hits(layer: GpuLayer, parcel: StudyParcelRecord): Promise<Hit[]> {
    const answered = await this.gpu.features(layer, bboxOf(parcel.geometry));
    const features = answered.filter((f) => f.geometry);
    // Sans aucune géométrie, l'intersection est inconnue : ce n'est pas « rien de publié ».
    if (answered.length > 0 && features.length === 0) throw new Error(`Couche ${layer} : réponse sans géométrie.`);
    const overlaps = await this.overlay.overlaps(parcel.geometry, features.map((f) => f.geometry!));
    return features.map((feature, i) => ({ parcel, feature, ...overlaps[i]! }));
  }

  private async layers(layers: readonly GpuLayer[], parcels: readonly StudyParcelRecord[]): Promise<Hit[]> {
    const found = await inGroups(parcels, PARCELS_AT_ONCE, async (p) => (await Promise.all(layers.map((l) => this.hits(l, p)))).flat());
    return found.flat();
  }

  private async constraints(
    layers: readonly GpuLayer[],
    parcels: readonly StudyParcelRecord[],
    describe: (properties: Record<string, unknown>) => Omit<ZoningConstraint, 'key' | 'parcelIds'>,
  ): Promise<ZoningConstraint[]> {
    const found = new Map<string, ZoningConstraint>();
    for (const hit of await this.layers(layers, parcels)) {
      // Une surface doit mordre sur la parcelle ; une ligne ou un point, seulement la toucher.
      const surface = /Polygon$/.test(hit.feature.geometry!.type);
      if (!hit.intersects || (surface && hit.areaM2 < MIN_CONSTRAINT_M2)) continue;
      const item = describe(hit.feature.properties);
      const key = `${item.code ?? ''}|${item.label}|${item.text ?? ''}`;
      const known = found.get(key) ?? { key, ...item, parcelIds: [] };
      if (!known.parcelIds.includes(hit.parcel.id)) known.parcelIds.push(hit.parcel.id);
      found.set(key, known);
    }
    return [...found.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }

  /** `persist` reçoit le déroulé à chaque étape (enregistré par l'appelant, vu pendant le calcul). */
  async analyze(parcels: readonly StudyParcelRecord[], persist: (steps: AnalysisStep[]) => Promise<void> = async () => {}): Promise<ZoningResult> {
    const progress = new AnalysisProgress(this.model.name ? [...ZONING_STEPS, RULES_STEP] : ZONING_STEPS, persist, () => new Date());
    const unavailable = (r: Known<unknown>) => ({ state: 'unavailable' as const, detail: r.status === 'ok' ? null : 'Le Géoportail de l’urbanisme n’a pas répondu' });

    const zonesById = new Map<string, ZoningZone>();
    const files = new Map<string, string>();
    const perParcel = await progress.run(
      'zones',
      () =>
        inGroups(parcels, PARCELS_AT_ONCE, async (parcel) => {
          const zones = await this.known(`Zones de ${parcel.id}`, async () => {
            const hits = await this.hits('zone-urba', parcel);
            const described = hits.map((h) => {
              const zone = this.zone(h.feature.properties);
              const file = annexUrl(h.feature.properties);
              if (file) files.set(zone.key, file);
              return { zone, areaM2: h.areaM2 };
            });
            const shares = zoneShares(
              described.map((d) => ({ key: d.zone.key, areaM2: d.areaM2 })),
              parcel.area,
            );
            for (const s of shares) {
              const zone = zonesById.get(s.key) ?? { ...described.find((d) => d.zone.key === s.key)!.zone };
              zone.areaM2 += s.areaM2;
              zonesById.set(s.key, zone);
            }
            return shares.map(({ key, share }) => ({ key, share }));
          });
          return { id: parcel.id, label: parcelLabel(parcel), communeCode: parcel.communeCode, areaM2: parcel.area, zones };
        }),
      (rows) => {
        const failed = rows.filter((r) => r.zones.status !== 'ok').length;
        if (failed === rows.length) return { state: 'unavailable', detail: 'Le Géoportail de l’urbanisme n’a pas répondu' };
        const names = [...zonesById.values()].map((z) => z.label);
        const detail = names.length > 0 ? `Zone${names.length > 1 ? 's' : ''} ${names.join(', ')}` : 'Aucune zone publiée sur ces parcelles';
        return { state: failed > 0 ? 'partial' : 'done', detail: failed > 0 ? `${detail} ; ${failed} parcelle(s) sans réponse` : detail };
      },
    );
    const zones = [...zonesById.values()].sort((a, b) => b.areaM2 - a.areaM2 || a.key.localeCompare(b.key));

    const count = (what: string) => (r: Known<unknown[]>) => (r.status === 'ok' ? { state: 'done' as const, detail: `${r.data.length} ${what}` } : unavailable(r));

    const prescriptions = await progress.run(
      'prescriptions',
      () =>
        this.known('Prescriptions', () =>
          this.constraints(['prescription-surf', 'prescription-lin', 'prescription-pct'], parcels, (p) => ({
            label: text(p, 'libelle') ?? 'Prescription sans libellé',
            text: text(p, 'txt'),
            code: text(p, 'typepsc'),
            url: text(p, 'urlfic'),
          })),
        ),
      count('prescription(s)'),
    );

    const servitudes = await progress.run(
      'servitudes',
      () =>
        this.known('Servitudes', () =>
          this.constraints(['assiette-sup-s', 'assiette-sup-l', 'assiette-sup-p'], parcels, (p) => ({
            label: text(p, 'nomsuplitt', 'nomass', 'typeass', 'suptype') ?? 'Servitude sans libellé',
            text: text(p, 'typeass'),
            code: text(p, 'suptype')?.toUpperCase() ?? null,
            url: text(p, 'urlfic'),
          })),
        ),
      count('servitude(s)'),
    );

    const documents = await progress.run(
      'documents',
      () =>
        this.known('Documents', async () => {
          const found = new Map<string, Extract<ZoningResult['documents'], { status: 'ok' }>['data'][number]>();
          for (const hit of await this.layers(['document'], parcels)) {
            const p = hit.feature.properties;
            const gpuDocId = text(p, 'gpu_doc_id', 'id');
            if (!hit.intersects || hit.areaM2 < MIN_CONSTRAINT_M2 || !gpuDocId) continue;
            found.set(gpuDocId, { gpuDocId, type: text(p, 'du_type'), title: text(p, 'grid_title'), partition: text(p, 'partition'), url: documentUrl(gpuDocId) });
          }
          return [...found.values()];
        }),
      count('document(s)'),
    );

    const codes = [...new Set(parcels.map((p) => p.communeCode))];
    const communes = await progress.run(
      'communes',
      () =>
        Promise.all(
          codes.map(async (code) => ({
            code,
            name: (await this.communes.byCode(code))?.name ?? null,
            rnu: await this.known(`RNU ${code}`, async () => {
              const rnu = await this.gpu.isRnu(code);
              if (rnu === null) throw new Error('Commune inconnue du Géoportail de l’urbanisme.');
              return rnu;
            }),
          })),
        ),
      (rows) => {
        const failed = rows.filter((r) => r.rnu.status !== 'ok').length;
        if (failed === rows.length) return { state: 'unavailable', detail: 'Le Géoportail de l’urbanisme n’a pas répondu' };
        const rnu = rows.filter((r) => r.rnu.status === 'ok' && r.rnu.data).map((r) => r.name ?? r.code);
        const detail = rnu.length > 0 ? `Au règlement national : ${rnu.join(', ')}` : 'Commune(s) dotée(s) d’un document';
        return failed > 0 ? { state: 'partial', detail: `${detail} ; ${failed} commune(s) sans réponse` } : { state: 'done', detail };
      },
    );

    const { read } = await progress.run(
      'chapters',
      () => this.locate(zones, files),
      ({ located, unread }) => {
        if (unread > 0 && located === 0) return { state: 'unavailable', detail: 'Le règlement écrit n’a pas pu être lu' };
        const detail = `${located} zone(s) sur ${zones.length} repérée(s) dans le règlement`;
        return unread > 0 ? { state: 'partial', detail: `${detail} ; ${unread} règlement(s) non lu(s)` } : { state: 'done', detail };
      },
    );

    if (this.model.name) {
      await progress.run(
        'rules',
        () => this.readRules(zones, read),
        ({ kept, rejected, failed, truncated }) => {
          if (failed > 0 && kept + rejected === 0) return { state: 'unavailable', detail: 'Le modèle de langage n’a pas répondu' };
          const detail = `${kept} règle(s) citée(s), ${rejected} proposition(s) écartée(s) faute de citation exacte`;
          return failed > 0 || truncated ? { state: 'partial', detail: `${detail} ; une partie du règlement n’a pas été lue` } : { state: 'done', detail };
        },
      );
    }

    return { version: ZONING_VERSION, communes, parcels: perParcel, zones, documents, prescriptions, servitudes };
  }

  private zone(p: Record<string, unknown>): ZoningZone {
    const label = text(p, 'libelle') ?? 'Zone sans nom';
    const documentId = text(p, 'idurba', 'partition');
    const typeCode = text(p, 'typezone');
    const gpuDocId = text(p, 'gpu_doc_id');
    return {
      key: `${documentId ?? ''}|${label}`,
      label,
      longLabel: text(p, 'libelong'),
      family: zoneFamily(typeCode),
      typeCode,
      documentId,
      approvedAt: formatGpuDate(text(p, 'datvalid', 'datappro')),
      regulationUrl: regulationUrl(p),
      regulationFile: text(p, 'nomfic'),
      documentPageUrl: gpuDocId && documentUrl(gpuDocId),
      areaM2: 0,
    };
  }
}
