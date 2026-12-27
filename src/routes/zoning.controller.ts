// Routes de l'analyse d'urbanisme (F-03), conformes à `zoningRoutes` du contrat.
import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';

import { type StudyZoning, type User, zoningRoutes } from '../contracts/index.ts';
import { ZoningService } from '../studies/zoning.service.ts';
import { CurrentUser } from './http/session.guard.ts';
import { Validate } from './http/validation.ts';

const r = zoningRoutes;
const path = (p: string) => p.replace(/^\/api\//, '');
const actor = (user: User, req: Request) => ({ userId: user.id, origin: 'api' as const, ip: req.ip ?? null });

@Controller('api')
export class ZoningController {
  constructor(private readonly zoning: ZoningService) {}

  @Get(path(r.studyZoning.path))
  get(@CurrentUser() user: User, @Req() req: Request, @Param(new Validate(r.studyZoning.params)) p: { id: string }): Promise<StudyZoning> {
    return this.zoning.get(actor(user, req), p.id);
  }

  @Post(path(r.studyZoningRequest.path))
  @HttpCode(r.studyZoningRequest.status)
  request(
    @CurrentUser() user: User,
    @Req() req: Request,
    @Param(new Validate(r.studyZoningRequest.params)) p: { id: string },
    @Body(new Validate(r.studyZoningRequest.body)) body: { force: boolean },
  ): Promise<StudyZoning> {
    return this.zoning.request(actor(user, req), p.id, body);
  }
}
