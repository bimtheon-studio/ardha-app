import { describe, expect, it } from 'vitest';

import { type EnvelopeRules, envelopeOf, levelsFor } from './envelope.ts';
import type { Polygon, Position } from './geometry.ts';

const LAT = 48.85;
const M_LAT = 111_200;
const M_LON = M_LAT * Math.cos((LAT * Math.PI) / 180);
const at = (x: number, y: number): Position => [2.4 + x / M_LON, LAT + y / M_LAT];
/** Rectangle de 40 m (voie, au sud) sur 20 m. */
const parcel: Polygon = { type: 'Polygon', coordinates: [[at(0, 0), at(40, 0), at(40, 20), at(0, 20), at(0, 0)]] };
const none: EnvelopeRules = { maxHeight: 12, setbackStreet: 0, setbackSide: 0, setbackRear: 0, footprintRatio: null, maxDepth: null };

describe('envelopeOf', () => {
  it('sans règle : toute la parcelle, la plus longue limite pour voie', () => {
    const e = envelopeOf([parcel], none);
    expect(e.streetEdges).toEqual([0]);
    expect(e.buildableArea / e.parcelArea).toBeCloseTo(1, 1);
    expect(e.volume).toBeCloseTo(e.footprint * 12);
    expect(e.cappedByRatio).toBe(false);
    expect(e.runs.length).toBeGreaterThan(0);
  });

  it('reculs par nature de limite : 5 m voie, 3 m côtés, 4 m fond', () => {
    const e = envelopeOf([parcel], { ...none, setbackStreet: 5, setbackSide: 3, setbackRear: 4 });
    expect(e.buildableArea).toBeGreaterThan(34 * 11 - 40);
    expect(e.buildableArea).toBeLessThan(34 * 11 + 40);
  });

  it('bande constructible depuis la voie choisie', () => {
    const e = envelopeOf([parcel], { ...none, maxDepth: 10 }, [1]);
    expect(e.streetEdges).toEqual([1]);
    expect(e.buildableArea).toBeGreaterThan(180);
    expect(e.buildableArea).toBeLessThan(220);
  });

  it('emprise au sol plafonnée', () => {
    const e = envelopeOf([parcel], { ...none, footprintRatio: 0.4 });
    expect(e.cappedByRatio).toBe(true);
    expect(e.footprint).toBeCloseTo(e.parcelArea * 0.4);
  });

  it('reculs qui ne laissent rien : volume nul', () => {
    const e = envelopeOf([parcel], { ...none, setbackStreet: 30 }, [99]);
    expect(e).toMatchObject({ buildableArea: 0, height: 0, volume: 0, runs: [] });
  });

  it('trou de la parcelle retiré, plus grand polygone retenu', () => {
    const hole = [at(10, 5), at(20, 5), at(20, 15), at(10, 15), at(10, 5)];
    const holed = envelopeOf([{ type: 'Polygon', coordinates: [parcel.coordinates[0]!, hole] }], none);
    expect(holed.buildableArea).toBeLessThan(720);
    const two = envelopeOf([{ type: 'MultiPolygon', coordinates: [[[at(100, 0), at(105, 0), at(105, 5), at(100, 0)]], parcel.coordinates] }], none);
    expect(two.buildableArea).toBeGreaterThan(700);
  });

  it('deux parcelles accolées : la limite mitoyenne ne compte pas', () => {
    const square = (x0: number, x1: number): Polygon => ({ type: 'Polygon', coordinates: [[at(x0, 0), at(x1, 0), at(x1, 20), at(x0, 20), at(x0, 0)]] });
    const together = envelopeOf([square(0, 20), square(20, 40)], { ...none, setbackSide: 3 });
    const alone = envelopeOf([parcel], { ...none, setbackSide: 3 });
    expect(together.buildableArea).toBeGreaterThan(alone.buildableArea - 30);
    expect(together.edges.some(([a, b]) => Math.abs(a[0] - 20) < 0.5 && Math.abs(b[0] - 20) < 0.5)).toBe(false);
  });

  it('sommet répété ignoré ; la voie par défaut est le plus long front, même s’il vient après', () => {
    const ring = [at(0, 0), at(20, 0), at(20, 0), at(20, 40), at(0, 40), at(0, 0)];
    const e = envelopeOf([{ type: 'Polygon', coordinates: [ring] }], none);
    expect(e.edges).toHaveLength(4);
    expect(e.streetEdges).toEqual([1]);
  });

  it('voisine au milieu d’un côté : seuls les deux bouts du côté restent extérieurs', () => {
    const neighbour: Polygon = { type: 'Polygon', coordinates: [[at(40, 5), at(50, 5), at(50, 15), at(40, 15), at(40, 5)]] };
    const e = envelopeOf([parcel, neighbour], none);
    const east = e.edges.filter(([a, b]) => Math.abs(a[0] - 40) < 0.5 && Math.abs(b[0] - 40) < 0.5);
    expect(east).toHaveLength(2);
  });

  it('niveaux de 3 m', () => {
    expect([levelsFor(2.9), levelsFor(9), levelsFor(-1)]).toEqual([0, 3, 0]);
  });
});
