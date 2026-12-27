// Contrat de la faisabilité d'une étude (F-07) : les hypothèses saisies sont enregistrées ; l'enveloppe
// et le bilan s'en déduisent (`feasibilityOf`), à l'écran comme en ligne de commande.
import { z } from 'zod';

import { route } from './routes.ts';

const metres = z.number('Indiquez une distance.').min(0, 'Distance négative.').max(200, 'Au plus 200 m.');
const share = z.number('Indiquez un taux.').min(0, 'Taux négatif.').max(1, 'Au plus 100 %.');
const amount = z.number('Indiquez un montant.').min(0, 'Montant négatif.').max(1e9, 'Montant trop grand.');

export const FeasibilityInputsSchema = z.object({
  maxHeight: z.number('Indiquez la hauteur maximale.').positive('Hauteur nulle.').max(200, 'Au plus 200 m.'),
  setbackStreet: metres,
  setbackSide: metres,
  setbackRear: metres,
  footprintRatio: share.nullable(),
  maxDepth: metres.nullable(),
  /** Limites tenues pour la voie ; `null` : la plus longue. */
  streetEdges: z.array(z.number().int().min(0)).max(500).nullable(),
  habitableRatio: share,
  salePriceInclVat: amount,
  salesVatRate: share,
  buildCostPerM2: amount,
  feesRate: share,
  marketingRate: share,
  financingRate: share,
  acquisitionRate: share,
  otherCosts: amount,
  landPrice: amount,
  targetMarginRate: share,
});

export const StudyFeasibility = z.object({
  inputs: FeasibilityInputsSchema.nullable(),
  savedAt: z.iso.datetime().nullable(),
  /** Les parcelles ont changé depuis la saisie : la voie et les règles sont à revoir. */
  stale: z.boolean(),
});
export type StudyFeasibility = z.infer<typeof StudyFeasibility>;

const byId = z.object({ id: z.uuid() });

export const feasibilityRoutes = {
  studyFeasibility: route({
    method: 'GET',
    path: '/api/studies/:id/feasibility',
    summary: 'Hypothèses de faisabilité enregistrées',
    body: undefined,
    params: byId,
    response: StudyFeasibility,
    status: 200,
    authenticated: true,
  }),
  studyFeasibilitySave: route({
    method: 'PUT',
    path: '/api/studies/:id/feasibility',
    summary: 'Enregistre les hypothèses de faisabilité',
    body: FeasibilityInputsSchema,
    params: byId,
    response: StudyFeasibility,
    status: 200,
    authenticated: true,
  }),
};
