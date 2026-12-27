// Faisabilité (F-07) : de l'enveloppe au bilan. Une seule fonction, lue par l'API, la CLI et l'écran.
import { type Balance, type BalanceInputs, balanceOf } from './balance.ts';
import { type Envelope, type EnvelopeRules, envelopeOf, levelsFor } from './envelope.ts';
import type { Surface } from './geometry.ts';

export type FeasibilityInputs = EnvelopeRules & Omit<BalanceInputs, 'floorArea'> & { streetEdges: number[] | null };

/** Hypothèses proposées, affichées et modifiables. Aucune règle d'urbanisme ni aucun prix n'en fait partie. */
export const FEASIBILITY_DEFAULTS = {
  habitableRatio: 0.82,
  salesVatRate: 0.2,
  feesRate: 0.12,
  marketingRate: 0.04,
  financingRate: 0.05,
  acquisitionRate: 0.075,
  otherCosts: 0,
  targetMarginRate: 0.1,
} as const;

export interface Feasibility {
  envelope: Envelope;
  levels: number;
  floorArea: number;
  balance: Balance;
}

export function feasibilityOf(parcels: readonly Surface[], inputs: FeasibilityInputs): Feasibility {
  const envelope = envelopeOf(parcels, inputs, inputs.streetEdges ?? undefined);
  const levels = levelsFor(envelope.height);
  const floorArea = envelope.footprint * levels;
  return { envelope, levels, floorArea, balance: balanceOf({ ...inputs, floorArea }) };
}
