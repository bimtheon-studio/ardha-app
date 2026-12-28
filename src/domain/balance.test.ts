import { describe, expect, it } from 'vitest';

import { type BalanceInputs, balanceOf, balanceWarning } from './balance.ts';

const inputs: BalanceInputs = {
  floorArea: 1000,
  habitableRatio: 0.8,
  salePriceInclVat: 6000,
  salesVatRate: 0.2,
  buildCostPerM2: 2000,
  feesRate: 0.12,
  marketingRate: 0.04,
  financingRate: 0.05,
  acquisitionRate: 0.075,
  otherCosts: 50_000,
  landPrice: 800_000,
  targetMarginRate: 0.1,
};

describe('balanceOf', () => {
  it('ventes HT, coûts et marge', () => {
    const b = balanceOf(inputs);
    expect(b.habitableArea).toBe(800);
    expect(b.revenue).toBeCloseTo(4_000_000);
    expect(b.costs).toMatchObject({ land: 800_000, build: 2_000_000, fees: 240_000 });
    expect(b.costs.total).toBeCloseTo((800_000 + 60_000 + 2_000_000 + 240_000 + 160_000 + 50_000) * 1.05);
    expect(b.margin).toBeCloseTo(b.revenue - b.costs.total);
    expect(b.marginRate).toBeCloseTo(b.margin / 4_000_000);
  });

  it('au prix de terrain maximal, la marge est exactement celle visée', () => {
    const at = balanceOf(inputs).maxLandPrice;
    expect(balanceOf({ ...inputs, landPrice: at }).marginRate).toBeCloseTo(0.1);
  });

  it('sans vente : pas de taux, terrain maximal négatif', () => {
    const b = balanceOf({ ...inputs, salePriceInclVat: 0 });
    expect(b.marginRate).toBeNull();
    expect(b.maxLandPrice).toBeLessThan(0);
  });
});

describe('avertissement du bilan', () => {
  it('seulement quand aucun prix de terrain n’atteint la marge visée', () => {
    expect(balanceWarning({ maxLandPrice: 0 })).toBeNull();
    expect(balanceWarning({ maxLandPrice: -1 })).toContain('terrain gratuit');
  });
});
