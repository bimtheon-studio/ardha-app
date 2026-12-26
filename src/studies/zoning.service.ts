// Analyse d'urbanisme d'une étude (F-03), côté API et CLI : lire l'analyse (périmée si les parcelles
// ont changé) et la demander au worker.
import { Injectable } from '@nestjs/common';

import { type StudyZoning, ZONING_VERSION, ZoningResult } from '../contracts/index.ts';
import { Clock } from '../shared/clock.ts';
import { AnalysesRepository } from './analyses.repository.ts';
import { ANALYZE_ZONING_JOB, StudyJobs } from './studies.jobs.ts';
import { type Actor, StudiesService } from './studies.service.ts';

export const ZONING_SOURCES: StudyZoning['sources'] = [
  { key: 'gpu', label: 'Géoportail de l’urbanisme (IGN et ministère chargé de l’urbanisme), par l’API Carto', url: 'https://www.geoportail-urbanisme.gouv.fr', licence: 'Licence ouverte 2.0' },
];

@Injectable()
export class ZoningService {
  constructor(
    private readonly studies: StudiesService,
    private readonly analyses: AnalysesRepository,
    private readonly jobs: StudyJobs,
    private readonly clock: Clock,
  ) {}

  async get(actor: Actor, id: string): Promise<StudyZoning> {
    const study = await this.studies.require(actor, id);
    const row = await this.analyses.get(id, 'zoning');
    if (!row) return { status: 'none', stale: false, requestedAt: null, computedAt: null, error: null, result: null, progress: [], sources: ZONING_SOURCES };
    // Un résultat d'une ancienne version du schéma ne se lit plus : il est à refaire.
    const parsed = ZoningResult.safeParse(row.result);
    return {
      status: row.status,
      stale: row.parcelsKey !== study.parcelsKey || (row.result !== null && (row.result as { version?: number }).version !== ZONING_VERSION),
      requestedAt: row.requestedAt.toISOString(),
      computedAt: row.computedAt?.toISOString() ?? null,
      error: row.error,
      // Une nouvelle demande garde l'ancien résultat en base sous la nouvelle empreinte : seul un
      // calcul terminé dit à quelles parcelles il répond.
      result: row.status === 'ready' && parsed.success ? parsed.data : null,
      progress: row.progress,
      sources: ZONING_SOURCES,
    };
  }

  /**
   * Demande l'analyse pour les parcelles actuelles ; sans effet si elle est à jour ou en cours, sauf
   * `force`. `worker: false` (CLI `--inline`) : la demande est notée, l'appelant calcule.
   */
  async request(actor: Actor, id: string, input: { force?: boolean } = {}, options: { worker?: boolean } = {}): Promise<StudyZoning> {
    const study = await this.studies.require(actor, id, { editable: true });
    const force = input.force ?? false;
    const { row, queued } = await this.analyses.request(id, 'zoning', study.parcelsKey, this.clock.now(), force);
    if (queued && options.worker !== false) await this.jobs.enqueue({ studyId: id, parcelsKey: study.parcelsKey, ...(force && { force }), requestedAt: row.requestedAt.toISOString() }, [ANALYZE_ZONING_JOB]);
    return this.get(actor, id);
  }

  /** Empreinte actuelle des parcelles de l'étude. */
  async key(id: string): Promise<string> {
    return (await this.studies.require({ userId: null, origin: 'cli' }, id)).parcelsKey;
  }
}
