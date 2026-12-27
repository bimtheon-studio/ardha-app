// Faisabilité d'une étude (F-07), côté API et CLI : lire et enregistrer les hypothèses.
import { Injectable } from '@nestjs/common';

import type { StudyFeasibility } from '../contracts/index.ts';
import type { FeasibilityInputs } from '../domain/index.ts';
import { Clock } from '../shared/clock.ts';
import { FeasibilityRepository } from './feasibility.repository.ts';
import { type Actor, StudiesService } from './studies.service.ts';

@Injectable()
export class FeasibilityService {
  constructor(
    private readonly studies: StudiesService,
    private readonly repository: FeasibilityRepository,
    private readonly clock: Clock,
  ) {}

  async get(actor: Actor, id: string): Promise<StudyFeasibility> {
    const study = await this.studies.require(actor, id);
    const row = await this.repository.get(id);
    if (!row) return { inputs: null, savedAt: null, stale: false };
    return { inputs: row.inputs, savedAt: row.savedAt.toISOString(), stale: row.parcelsKey !== study.parcelsKey };
  }

  async save(actor: Actor, id: string, inputs: FeasibilityInputs): Promise<StudyFeasibility> {
    const study = await this.studies.require(actor, id, { editable: true });
    const values = { parcelsKey: study.parcelsKey, inputs, savedAt: this.clock.now() };
    await this.repository.save(id, values);
    return this.get(actor, id);
  }

  /** Parcelles de l'étude, pour calculer l'enveloppe et le bilan. */
  async parcels(actor: Actor, id: string) {
    return (await this.studies.get(actor, id)).parcels.map((p) => p.geometry);
  }
}
