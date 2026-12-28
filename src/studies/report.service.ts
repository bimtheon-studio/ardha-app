// Rapport d'une étude (F-08), côté API et CLI : rassemble les analyses, écarte ce qui ne vaut plus et
// liste ce qui manque. Ne lance aucun calcul.
import { Injectable } from '@nestjs/common';

import type { StudyMarket, StudyReport, StudyRisks, StudyZoning } from '../contracts/index.ts';
import { FeasibilityService } from './feasibility.service.ts';
import { MarketService } from './market.service.ts';
import { reportGaps } from './report-gaps.ts';
import { RisksService } from './risks.service.ts';
import { type Actor, StudiesService } from './studies.service.ts';
import { ZoningService } from './zoning.service.ts';

/** Un résultat ne se remet à un client que calculé, terminé et à jour des parcelles. */
function current<T extends Pick<StudyZoning | StudyRisks | StudyMarket, 'status' | 'stale'>>(analysis: T): boolean {
  return analysis.status === 'ready' && !analysis.stale;
}

@Injectable()
export class ReportService {
  constructor(
    private readonly studies: StudiesService,
    private readonly zoning: ZoningService,
    private readonly risks: RisksService,
    private readonly market: MarketService,
    private readonly feasibility: FeasibilityService,
  ) {}

  async get(actor: Actor, id: string): Promise<StudyReport> {
    const study = await this.studies.get(actor, id);
    const [zoning, risks, market, feasibility] = await Promise.all([
      this.zoning.get(actor, id),
      this.risks.get(actor, id),
      this.market.get(actor, id),
      this.feasibility.get(actor, id),
    ]);
    const shown = {
      zoning: current(zoning) ? zoning : { ...zoning, result: null },
      risks: current(risks) ? { ...risks, partial: null } : { ...risks, result: null, partial: null, axes: null, surcharges: null },
      market: current(market) ? market : { ...market, result: null },
      feasibility: feasibility.stale ? { ...feasibility, inputs: null } : feasibility,
    };
    return { study, ...shown, gaps: reportGaps({ zoning, risks, market, feasibility }) };
  }
}
