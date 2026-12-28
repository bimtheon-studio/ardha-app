// File « exports » : les fichiers qu'un appelant attend (PDF du rapport, F-08). Séparée des analyses
// pour ne pas faire la queue derrière elles.
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';

import { reportPdf } from '../exports/report-pdf.ts';
import { FileStore } from '../shared/files.ts';
import { EXPORTS_QUEUE } from '../shared/queues.ts';
import { type ReportPdfJob, reportFileKey } from '../studies/report.exports.ts';
import { ReportService } from '../studies/report.service.ts';

@Processor(EXPORTS_QUEUE, { concurrency: 2 })
export class ExportsProcessor extends WorkerHost {
  constructor(
    private readonly report: ReportService,
    private readonly files: FileStore,
  ) {
    super();
  }

  async process(job: Job<ReportPdfJob>): Promise<{ bytes: number }> {
    const { studyId, actor, author, balance, deadline } = job.data;
    if (Date.now() > deadline) return { bytes: 0 };
    const pdf = await reportPdf(await this.report.get(actor, studyId), { author, balance, now: new Date() });
    await this.files.put(reportFileKey(job.id!), pdf, 'application/pdf');
    return { bytes: pdf.length };
  }
}
