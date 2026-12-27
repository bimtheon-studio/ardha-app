// Routes de la faisabilité (F-07), conformes à `feasibilityRoutes` du contrat.
import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import type { Request } from 'express';

import { feasibilityRoutes, type StudyFeasibility, type User } from '../contracts/index.ts';
import type { FeasibilityInputs } from '../domain/index.ts';
import { FeasibilityService } from '../studies/feasibility.service.ts';
import { CurrentUser } from './http/session.guard.ts';
import { Validate } from './http/validation.ts';

const r = feasibilityRoutes;
const path = (p: string) => p.replace(/^\/api\//, '');
const actor = (user: User, req: Request) => ({ userId: user.id, origin: 'api' as const, ip: req.ip ?? null });

@Controller('api')
export class FeasibilityController {
  constructor(private readonly feasibility: FeasibilityService) {}

  @Get(path(r.studyFeasibility.path))
  get(@CurrentUser() user: User, @Req() req: Request, @Param(new Validate(r.studyFeasibility.params)) p: { id: string }): Promise<StudyFeasibility> {
    return this.feasibility.get(actor(user, req), p.id);
  }

  @Put(path(r.studyFeasibilitySave.path))
  save(
    @CurrentUser() user: User,
    @Req() req: Request,
    @Param(new Validate(r.studyFeasibilitySave.params)) p: { id: string },
    @Body(new Validate(r.studyFeasibilitySave.body)) body: FeasibilityInputs,
  ): Promise<StudyFeasibility> {
    return this.feasibility.save(actor(user, req), p.id, body);
  }
}
