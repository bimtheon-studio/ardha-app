// Analyses des études (PLAN §4) : une ligne par étude et par type. L'état du travail vit ici, pas
// dans Redis : la réconciliation relance ce qui s'est perdu.
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, lt, or, sql } from 'drizzle-orm';

import type { AnalysisStep, MarketResult, RisksPartial, RisksResult, ZoningResult } from '../contracts/index.ts';
import { DB, type Db } from '../db/db.ts';
import { studyAnalysis, studyFeasibility, type StudyAnalysisRow } from '../db/schema.ts';

export type AnalysisKind = StudyAnalysisRow['kind'];

/** Exécution en cours d'une analyse : la demande qu'elle sert et son rang de tentative. */
export type AnalysisRun = Pick<StudyAnalysisRow, 'requestedAt' | 'attempts'>;

/** Écritures réservées à la dernière exécution lancée : une plus ancienne qui finit après ne l'écrase pas. */
const sameRun = (run?: AnalysisRun) => (run ? and(eq(studyAnalysis.requestedAt, run.requestedAt), eq(studyAnalysis.attempts, run.attempts)) : undefined);

@Injectable()
export class AnalysesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async get(studyId: string, kind: AnalysisKind): Promise<StudyAnalysisRow | undefined> {
    const [r] = await this.db.select().from(studyAnalysis).where(and(eq(studyAnalysis.studyId, studyId), eq(studyAnalysis.kind, kind)));
    return r;
  }

  /**
   * Demande l'analyse pour une empreinte : rend `queued: false` si elle est déjà à jour ou en cours
   * pour cette empreinte (sauf `force`). Le résultat précédent reste visible pendant le calcul.
   */
  async request(studyId: string, kind: AnalysisKind, parcelsKey: string, now: Date, force: boolean): Promise<{ row: StudyAnalysisRow; queued: boolean }> {
    const current = await this.get(studyId, kind);
    if (current && current.parcelsKey === parcelsKey && !force && current.status !== 'failed') return { row: current, queued: false };
    const [row] = await this.db
      .insert(studyAnalysis)
      .values({ studyId, kind, status: 'queued', parcelsKey, requestedAt: now })
      .onConflictDoUpdate({
        target: [studyAnalysis.studyId, studyAnalysis.kind],
        set: { status: 'queued', parcelsKey, requestedAt: now, startedAt: null, error: null, attempts: 0, progress: [], partial: null },
      })
      .returning();
    return { row: row!, queued: true };
  }

  /**
   * Passe en cours si l'analyse attend toujours cette empreinte (et cette demande, quand le job la
   * nomme : la reprise d'un ancien job ne s'attribue pas une demande plus récente) ; `null` sinon.
   */
  async markRunning(studyId: string, kind: AnalysisKind, parcelsKey: string, now: Date, requestedAt?: Date): Promise<AnalysisRun | null> {
    const r = await this.db
      .update(studyAnalysis)
      .set({ status: 'running', startedAt: now, attempts: sql`${studyAnalysis.attempts} + 1`, progress: [], partial: null })
      .where(
        and(
          eq(studyAnalysis.studyId, studyId),
          eq(studyAnalysis.kind, kind),
          eq(studyAnalysis.parcelsKey, parcelsKey),
          requestedAt && eq(studyAnalysis.requestedAt, requestedAt),
        ),
      )
      .returning({ requestedAt: studyAnalysis.requestedAt, attempts: studyAnalysis.attempts });
    return r[0] ?? null;
  }

  /** Déroulé du calcul en cours et parties déjà connues du résultat, tant que l'analyse vaut pour cette empreinte. */
  async saveProgress(studyId: string, kind: AnalysisKind, parcelsKey: string, progress: AnalysisStep[], partial: RisksPartial | null = null, run?: AnalysisRun): Promise<void> {
    await this.db
      .update(studyAnalysis)
      .set({ progress, partial })
      .where(and(eq(studyAnalysis.studyId, studyId), eq(studyAnalysis.kind, kind), eq(studyAnalysis.parcelsKey, parcelsKey), eq(studyAnalysis.status, 'running'), sameRun(run)));
  }

  async markReady(studyId: string, kind: AnalysisKind, parcelsKey: string, result: RisksResult | MarketResult | ZoningResult, now: Date, run?: AnalysisRun): Promise<boolean> {
    const r = await this.db
      .update(studyAnalysis)
      .set({ status: 'ready', result, partial: null, error: null, computedAt: now })
      .where(and(eq(studyAnalysis.studyId, studyId), eq(studyAnalysis.kind, kind), eq(studyAnalysis.parcelsKey, parcelsKey), sameRun(run)))
      .returning({ id: studyAnalysis.id });
    return r.length > 0;
  }

  async markFailed(studyId: string, kind: AnalysisKind, parcelsKey: string, error: string, run?: AnalysisRun): Promise<void> {
    await this.db
      .update(studyAnalysis)
      .set({ status: 'failed', error, partial: null })
      .where(and(eq(studyAnalysis.studyId, studyId), eq(studyAnalysis.kind, kind), eq(studyAnalysis.parcelsKey, parcelsKey), sameRun(run)));
  }

  /** Échoue une demande encore en attente pour cette empreinte ; un résultat prêt ou une demande plus récente restent. */
  async abandon(studyId: string, kind: AnalysisKind, parcelsKey: string, error: string): Promise<void> {
    await this.db
      .update(studyAnalysis)
      .set({ status: 'failed', error, partial: null })
      .where(and(eq(studyAnalysis.studyId, studyId), eq(studyAnalysis.kind, kind), eq(studyAnalysis.parcelsKey, parcelsKey), inArray(studyAnalysis.status, ['queued', 'running'])));
  }

  /** En file depuis avant `queuedBefore`, ou en cours depuis avant `runningBefore` : leur job s'est perdu. */
  async stalled(queuedBefore: Date, runningBefore: Date): Promise<Pick<StudyAnalysisRow, 'studyId' | 'kind' | 'parcelsKey'>[]> {
    return this.db
      .select({ studyId: studyAnalysis.studyId, kind: studyAnalysis.kind, parcelsKey: studyAnalysis.parcelsKey })
      .from(studyAnalysis)
      .where(
        or(
          and(eq(studyAnalysis.status, 'queued'), lt(studyAnalysis.requestedAt, queuedBefore)),
          and(eq(studyAnalysis.status, 'running'), lt(studyAnalysis.startedAt, runningBefore)),
        ),
      )
      .limit(100);
  }

  /** Des hypothèses de faisabilité sont-elles saisies pour ces parcelles ? */
  async hasFeasibility(studyId: string, parcelsKey: string): Promise<boolean> {
    const rows = await this.db
      .select({ studyId: studyFeasibility.studyId })
      .from(studyFeasibility)
      .where(and(eq(studyFeasibility.studyId, studyId), eq(studyFeasibility.parcelsKey, parcelsKey)));
    return rows.length > 0;
  }

  /** États des analyses d'une étude (ses étapes). */
  async statuses(studyId: string): Promise<Pick<StudyAnalysisRow, 'kind' | 'status' | 'parcelsKey'>[]> {
    return this.db
      .select({ kind: studyAnalysis.kind, status: studyAnalysis.status, parcelsKey: studyAnalysis.parcelsKey })
      .from(studyAnalysis)
      .where(eq(studyAnalysis.studyId, studyId));
  }
}
