// Route du rapport (F-08), conforme à `reportRoutes` du contrat.
import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

import { type ParamsOf, type QueryOf, reportRoutes, type StudyReport, type User } from '../contracts/index.ts';
import { ReportExports } from '../studies/report.exports.ts';
import { ReportService } from '../studies/report.service.ts';
import { CurrentUser } from './http/session.guard.ts';
import { Validate } from './http/validation.ts';

const r = reportRoutes;
const path = (p: string) => p.replace(/^\/api\//, '');

@Controller('api')
export class ReportController {
  constructor(
    private readonly report: ReportService,
    private readonly exports: ReportExports,
  ) {}

  @Get(path(r.studyReport.path))
  get(@CurrentUser() user: User, @Req() req: Request, @Param(new Validate(r.studyReport.params)) p: { id: string }): Promise<StudyReport> {
    return this.report.get({ userId: user.id, origin: 'api', ip: req.ip ?? null }, p.id);
  }

  @Get(path(r.studyReportPdf.path))
  async pdf(
    @CurrentUser() user: User,
    @Req() req: Request,
    @Param(new Validate(r.studyReportPdf.params)) p: ParamsOf<(typeof r)['studyReportPdf']>,
    @Query(new Validate(r.studyReportPdf.query)) q: QueryOf<(typeof r)['studyReportPdf']>,
    @Res() res: Response,
  ): Promise<void> {
    const actor = { userId: user.id, origin: 'api' as const, ip: req.ip ?? null };
    const { body, fileName } = await this.exports.pdf(actor, p.id, { author: user.name, balance: q.balance !== '0' });
    res.attachment(fileName).set({ 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store' }).send(body);
  }
}
