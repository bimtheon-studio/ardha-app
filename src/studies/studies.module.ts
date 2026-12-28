// Études (F-02) : données client, partagées par l'API, le worker et la CLI ; ne sort jamais.
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';

import { AuditLog } from '../audit/audit-log.ts';
import { GeoModule } from '../geo/geo.module.ts';
import { EXPORTS_QUEUE, STUDIES_QUEUE } from '../shared/queues.ts';
import { AnalysesRepository } from './analyses.repository.ts';
import { FeasibilityRepository } from './feasibility.repository.ts';
import { FeasibilityService } from './feasibility.service.ts';
import { MarketService } from './market.service.ts';
import { ReportExports } from './report.exports.ts';
import { ReportService } from './report.service.ts';
import { RisksService } from './risks.service.ts';
import { ZoningService } from './zoning.service.ts';
import { StudyJobs } from './studies.jobs.ts';
import { StudiesRepository } from './studies.repository.ts';
import { StudiesService } from './studies.service.ts';

const providers = [StudiesRepository, StudiesService, AnalysesRepository, RisksService, MarketService, ZoningService, FeasibilityRepository, FeasibilityService, ReportService, ReportExports, StudyJobs, AuditLog];
const queues = BullModule.registerQueue({ name: STUDIES_QUEUE }, { name: EXPORTS_QUEUE });

@Module({ imports: [GeoModule, queues], providers, exports: [...providers, queues] })
export class StudiesModule {}
