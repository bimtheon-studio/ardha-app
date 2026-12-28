// PDF du rapport (F-08), côté API : le worker le fabrique (PLAN §3), l'API attend puis le rend. Rien
// n'est gardé : le fichier passe par le magasin et en est retiré aussitôt.
import { randomUUID } from 'node:crypto';

import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';

import { DomainError } from '../shared/errors.ts';
import { FileStore } from '../shared/files.ts';
import { EXPORTS_QUEUE } from '../shared/queues.ts';
import { reportFileName } from '../exports/report-pdf.ts';
import { type Actor, StudiesService } from './studies.service.ts';

export const REPORT_PDF_JOB = 'report:pdf';

export interface ReportPdfJob {
  studyId: string;
  actor: Actor;
  author: string | null;
  balance: boolean;
  /** Au-delà, plus personne n'attend : le worker ne fabrique rien. */
  deadline: number;
}

export const reportFileKey = (jobId: string) => `exports/${jobId}.pdf`;

@Injectable()
export class ReportExports {
  /** Attente maximale du worker, et pas entre deux regards. */
  timeoutMs = 30_000;
  pollMs = 100;

  constructor(
    private readonly studies: StudiesService,
    private readonly files: FileStore,
    @InjectQueue(EXPORTS_QUEUE) private readonly queue: Queue,
  ) {}

  async pdf(actor: Actor, studyId: string, options: { author: string | null; balance: boolean }): Promise<{ body: Buffer; fileName: string }> {
    // Le droit de lire l'étude se vérifie avant de déposer quoi que ce soit.
    const study = await this.studies.get(actor, studyId);
    const jobId = randomUUID();
    const data: ReportPdfJob = { studyId, actor, ...options, deadline: Date.now() + this.timeoutMs };
    const job = await this.queue.add(REPORT_PDF_JOB, data, { jobId, attempts: 1, removeOnComplete: { age: 60 }, removeOnFail: { age: 3600 } });
    while (Date.now() < data.deadline) {
      const state = await job.getState();
      if (state === 'failed') break;
      if (state === 'completed') {
        const file = await this.files.get(reportFileKey(jobId));
        if (!file) break;
        await this.files.delete(reportFileKey(jobId));
        return { body: file.body, fileName: reportFileName(study.name) };
      }
      await new Promise((resolve) => setTimeout(resolve, this.pollMs));
    }
    throw new DomainError('export-unavailable');
  }
}
