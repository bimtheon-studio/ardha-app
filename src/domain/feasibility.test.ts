import { describe, expect, it } from 'vitest';

import { FEASIBILITY_DEFAULTS, feasibilityOf } from './feasibility.ts';
import type { Polygon } from './geometry.ts';

const parcel: Polygon = { type: 'Polygon', coordinates: [[[2.4, 48.85], [2.4005, 48.85], [2.4005, 48.8502], [2.4, 48.8502], [2.4, 48.85]]] };

describe('feasibilityOf', () => {
  it('surface de plancher : emprise multipliée par les niveaux', () => {
    const f = feasibilityOf([parcel], {
      ...FEASIBILITY_DEFAULTS,
      maxHeight: 10,
      setbackStreet: 0,
      setbackSide: 0,
      setbackRear: 0,
      footprintRatio: 0.5,
      maxDepth: null,
      streetEdges: null,
      salePriceInclVat: 6000,
      buildCostPerM2: 2000,
      landPrice: 0,
    });
    expect(f.levels).toBe(3);
    expect(f.floorArea).toBeCloseTo(f.envelope.footprint * 3);
    expect(f.balance.habitableArea).toBeCloseTo(f.floorArea * 0.82);
  });
});
