// Contrat du rapport d'une étude (F-08) : l'étude et ses quatre analyses, telles qu'elles peuvent être
// remises à un client, avec la liste de ce qui manque. Une analyse périmée ou inachevée n'est pas
// transmise : elle figure dans les manques.
import { z } from 'zod';

import { StudyFeasibility } from './feasibility.ts';
import { StudyMarket } from './market.ts';
import { StudyRisks } from './risks.ts';
import { route } from './routes.ts';
import { Study } from './studies.ts';
import { StudyZoning } from './zoning.ts';

export const ReportSection = z.enum(['urbanism', 'risks', 'market', 'feasibility']);
export type ReportSection = z.infer<typeof ReportSection>;

export const ReportGap = z.object({
  section: ReportSection,
  /**
   * `todo` : analyse à lancer (jamais faite, périmée ou en échec) ; `retry` : une source n'a pas
   * répondu ; `computing` : calcul en cours ; `manual` : rien à relancer, à compléter à la main.
   */
  kind: z.enum(['todo', 'retry', 'computing', 'manual']),
  text: z.string(),
});
export type ReportGap = z.infer<typeof ReportGap>;

export const StudyReport = z.object({
  study: Study,
  zoning: StudyZoning,
  risks: StudyRisks,
  market: StudyMarket,
  feasibility: StudyFeasibility,
  gaps: z.array(ReportGap),
});
export type StudyReport = z.infer<typeof StudyReport>;

export const reportRoutes = {
  studyReport: route({
    method: 'GET',
    path: '/api/studies/:id/report',
    summary: 'Rapport de l’étude : analyses à jour et liste de ce qui manque',
    body: undefined,
    params: z.object({ id: z.uuid('Étude inconnue.') }),
    response: StudyReport,
    status: 200,
    authenticated: true,
  }),
  studyReportPdf: route({
    method: 'GET',
    path: '/api/studies/:id/report.pdf',
    summary: 'Rapport de l’étude en PDF, fabriqué par le worker ; `balance=0` retire le bilan financier',
    body: undefined,
    params: z.object({ id: z.uuid('Étude inconnue.') }),
    query: z.object({ balance: z.enum(['0', '1']).optional() }),
    response: undefined,
    produces: 'application/pdf',
    status: 200,
    authenticated: true,
  }),
};
