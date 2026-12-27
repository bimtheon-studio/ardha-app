// Enveloppe constructible d'un terrain (F-07) : une grille de cellules à l'intérieur de la parcelle,
// dont on retire celles trop près d'une limite (recul par nature de limite) ou trop loin de la voie
// (bande constructible). Calcul d'étude, pas un permis : prospects (« D ≥ H/2 ») et règles de
// gabarit ne sont pas modélisés.
import { areaM2, bboxOf, inPolygon, type Point, polygonsOf, type Position, projector, segmentPointDistance, type Surface } from './geometry.ts';

export interface EnvelopeRules {
  /** Hauteur maximale, en mètres. */
  maxHeight: number;
  setbackStreet: number;
  setbackSide: number;
  setbackRear: number;
  /** Emprise au sol maximale, de 0 à 1 ; `null` : pas de limite. */
  footprintRatio: number | null;
  /** Profondeur de la bande constructible depuis la voie, en mètres ; `null` : pas de limite. */
  maxDepth: number | null;
}

export interface Envelope {
  parcelArea: number;
  /** Côté d'une cellule, en mètres. */
  cell: number;
  /** Segments de cellules constructibles `[x, y, longueur]`, en mètres depuis le coin sud-ouest. */
  runs: [number, number, number][];
  /** Indice de la limite tenue pour la voie, dans l'anneau extérieur. */
  streetEdge: number;
  /** Surface constructible après reculs et bande, en m². */
  buildableArea: number;
  /** Surface retenue après l'emprise maximale, en m². */
  footprint: number;
  height: number;
  volume: number;
  /** Vrai quand l'emprise maximale réduit la surface constructible. */
  cappedByRatio: boolean;
}

/** Niveaux habitables dans une hauteur donnée (3 m par niveau). */
export const LEVEL_HEIGHT = 3;
export const levelsFor = (height: number) => Math.max(0, Math.floor(height / LEVEL_HEIGHT + 1e-9));

function outerRing(g: Surface): Position[] {
  let best: Position[] = [];
  let bestArea = -1;
  for (const rings of polygonsOf(g)) {
    const a = areaM2({ type: 'Polygon', coordinates: rings as Position[][] });
    if (a > bestArea && rings[0]) [best, bestArea] = [[...rings[0]], a];
  }
  return best;
}

/** Résolution telle que la grille reste sous ~40 000 cellules. */
function cellSize(width: number, depth: number): number {
  return Math.max(0.5, Math.ceil(Math.sqrt((width * depth) / 40_000) * 2) / 2);
}

export function envelopeOf(parcel: Surface, rules: EnvelopeRules, streetEdge?: number): Envelope {
  const [w, s] = bboxOf(parcel);
  const project = projector(w, s);
  const ring = outerRing(parcel).map(project);
  const holes = polygonsOf(parcel).flatMap((rings) => rings.slice(1).map((r) => r.map(project)));
  const edges = ring.slice(0, -1).map((a, i): [Point, Point] => [a, ring[i + 1]!]);
  const length = ([a, b]: [Point, Point]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const middle = ([a, b]: [Point, Point]): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  // Faute d'indication, la voie est la plus longue limite : à corriger à l'écran.
  const street =
    streetEdge !== undefined && edges[streetEdge]
      ? streetEdge
      : edges.reduce((best, e, i) => (length(e) > length(edges[best]!) ? i : best), 0);
  const streetMiddle = edges[street] ? middle(edges[street]) : ([0, 0] as Point);
  const away = (e: [Point, Point]) => Math.hypot(middle(e)[0] - streetMiddle[0], middle(e)[1] - streetMiddle[1]);
  const rear = edges.reduce((best, e, i) => (i !== street && (best === -1 || away(e) > away(edges[best]!)) ? i : best), -1);
  const setback = (i: number) => (i === street ? rules.setbackStreet : i === rear ? rules.setbackRear : rules.setbackSide);

  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const cell = cellSize(maxX - minX, maxY - minY);
  const runs: Envelope['runs'] = [];
  let count = 0;
  for (let y = minY + cell / 2; y < maxY; y += cell) {
    let start: number | null = null;
    for (let x = minX + cell / 2; x < maxX + cell; x += cell) {
      const p: Point = [x, y];
      const inside =
        inPolygon(p, [ring, ...holes]) &&
        edges.every(([a, b], i) => segmentPointDistance(p, a, b) >= setback(i) - 1e-6) &&
        (rules.maxDepth === null || !edges[street] || segmentPointDistance(p, ...edges[street]) <= rules.maxDepth);
      if (inside) {
        start ??= x - cell / 2;
        count++;
      } else if (start !== null) {
        runs.push([start, y - cell / 2, x - cell / 2 - start]);
        start = null;
      }
    }
  }
  const parcelArea = areaM2(parcel);
  const buildableArea = count * cell * cell;
  const allowed = rules.footprintRatio === null ? Infinity : rules.footprintRatio * parcelArea;
  const footprint = Math.min(buildableArea, allowed);
  const height = buildableArea > 0 ? Math.max(0, rules.maxHeight) : 0;
  return { parcelArea, cell, runs, streetEdge: street, buildableArea, footprint, height, volume: footprint * height, cappedByRatio: buildableArea > allowed };
}
