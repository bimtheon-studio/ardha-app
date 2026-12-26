// Exécution d'une analyse d'urbanisme demandée (job `study:analyze-zoning`) : passe l'analyse en cours,
// la calcule sur les parcelles de l'étude, l'enregistre si elle vaut toujours pour elles.
import { Injectable } from '@nestjs/common';

import { type AnalysisStep, ZoningResult } from '../contracts/index.ts';
import { parcelsKey } from '../domain/index.ts';
import { Clock } from '../shared/clock.ts';
import { AnalysesRepository } from '../studies/analyses.repository.ts';
import type { StudyJob } from '../studies/studies.jobs.ts';
import { StudiesRepository } from '../studies/studies.repository.ts';
import { ZoningAnalyzer } from './zoning-analyzer.ts';

export type ZoningRunResult = 'done' | 'stale';

@Injectable()
export class ZoningAnalyses {
  constructor(
    private readonly analyzer: ZoningAnalyzer,
    private readonly analyses: AnalysesRepository,
    private readonly studies: StudiesRepository,
    private readonly clock: Clock,
  ) {}

  /** `final` : dernière tentative, un échec est enregistré. */
  async run(job: StudyJob, final = true, onProgress?: (steps: AnalysisStep[]) => void): Promise<ZoningRunResult> {
    const study = await this.studies.get(job.studyId);
    if (!study) return 'stale';
    if (study.parcelsKey !== job.parcelsKey) {
      // La demande attendrait sans fin un calcul qui n'aura pas lieu : on la ferme pour permettre la relance.
      await this.analyses.abandon(job.studyId, 'zoning', job.parcelsKey, 'Les parcelles ont changé avant le calcul. Relancez l’analyse.');
      return 'stale';
    }
    const run = await this.analyses.markRunning(job.studyId, 'zoning', job.parcelsKey, this.clock.now(), job.requestedAt ? new Date(job.requestedAt) : undefined);
    if (!run) return 'stale';
    try {
      const persist = async (steps: AnalysisStep[]) => {
        onProgress?.(steps);
        await this.analyses.saveProgress(job.studyId, 'zoning', job.parcelsKey, steps, null, run);
      };
      const parcels = await this.studies.parcels(job.studyId);
      // Une parcelle retirée entre les deux lectures : ce ne sont plus les parcelles demandées.
      if (parcelsKey(parcels.map((p) => p.id)) !== job.parcelsKey) {
        await this.analyses.abandon(job.studyId, 'zoning', job.parcelsKey, 'Les parcelles ont changé avant le calcul. Relancez l’analyse.');
        return 'stale';
      }
      const result = ZoningResult.parse(await this.analyzer.analyze(parcels, persist));
      return (await this.analyses.markReady(job.studyId, 'zoning', job.parcelsKey, result, this.clock.now(), run)) ? 'done' : 'stale';
    } catch (error) {
      if (final) await this.analyses.markFailed(job.studyId, 'zoning', job.parcelsKey, 'L’analyse d’urbanisme a échoué. Relancez-la dans un instant.', run);
      throw error;
    }
  }
}
