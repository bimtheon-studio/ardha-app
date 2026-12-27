// Hypothèses de faisabilité (F-07) : une ligne par étude.
import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';

import { DB, type Db } from '../db/db.ts';
import { studyFeasibility } from '../db/schema.ts';
import type { FeasibilityInputs } from '../domain/index.ts';

@Injectable()
export class FeasibilityRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async get(studyId: string) {
    const [row] = await this.db.select().from(studyFeasibility).where(eq(studyFeasibility.studyId, studyId));
    return row;
  }

  async save(studyId: string, values: { parcelsKey: string; inputs: FeasibilityInputs; savedAt: Date }): Promise<void> {
    await this.db.insert(studyFeasibility).values({ studyId, ...values }).onConflictDoUpdate({ target: studyFeasibility.studyId, set: values });
  }
}
