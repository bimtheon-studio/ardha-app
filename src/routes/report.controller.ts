// Route du rapport (F-08), conforme à `reportRoutes` du contrat.
import { Controller, Get, Param, Req } from '@nestjs/common';
import type { Request } from 'express';

import { reportRoutes, type StudyReport, type User } from '../contracts/index.ts';
import { ReportService } from '../studies/report.service.ts';
import { CurrentUser } from './http/session.guard.ts';
import { Validate } from './http/validation.ts';

const r = reportRoutes;
const path = (p: string) => p.replace(/^\/api\//, '');

@Controller('api')
export class ReportController {
  constructor(private readonly report: ReportService) {}

  @Get(path(r.studyReport.path))
  get(@CurrentUser() user: User, @Req() req: Request, @Param(new Validate(r.studyReport.params)) p: { id: string }): Promise<StudyReport> {
    return this.report.get({ userId: user.id, origin: 'api', ip: req.ip ?? null }, p.id);
  }
}
