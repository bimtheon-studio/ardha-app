// Enveloppe constructible d'un terrain (F-07) : une grille de cellules à l'intérieur de la parcelle,
// dont on retire celles trop près d'une limite (recul par nature de limite) ou trop loin de la voie
// (bande constructible). Calcul d'étude, pas un permis : prospects (« D ≥ H/2 ») et règles de
// gabarit ne sont pas modélisés.
import { areaM2, bboxOf, inPolygon, type Point, polygonsOf, projector, segmentPointDistance, type Surface } from './geometry.ts';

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
  /** Limites extérieures du terrain `[[x, y], [x, y]]`, dans le même repère que `runs`. */
  edges: [Point, Point][];
  /** Indices dans `edges` des limites tenues pour la voie. */
  streetEdges: number[];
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

type Parcel = { ring: Point[]; holes: Point[][] };

/** Pas d'échantillonnage d'une limite, pour écarter ce qu'elle partage avec une parcelle voisine. */
const SAMPLE = 0.5;
/** Écart sous lequel deux limites sont mitoyennes, en mètres. */
const SHARED = 0.3;

/**
 * Limites extérieures d'un terrain de plusieurs parcelles : de chaque côté, les tronçons qui ne
 * longent aucune autre parcelle. Un côté intact reste entier.
 */
function outerEdges(parcels: readonly Parcel[]): [Point, Point][] {
  const sides = parcels.map((p) => p.ring.slice(0, -1).map((a, i): [Point, Point] => [a, p.ring[i + 1]!]));
  return sides.flatMap((own, i) =>
    own.flatMap(([a, b]) => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length === 0) return [];
      const steps = Math.max(1, Math.ceil(length / SAMPLE));
      const point = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const shared = (p: Point) => sides.some((other, j) => j !== i && other.some(([c, d]) => segmentPointDistance(p, c, d) <= SHARED));
      const kept: [Point, Point][] = [];
      let from: number | null = null;
      for (let k = 0; k <= steps; k++) {
        const free = k < steps && !shared(point((k + 0.5) / steps));
        if (free) from ??= k;
        else if (from !== null) {
          // Au ras d'un angle, le voisinage de la parcelle d'à côté rognerait un pas : on le rend.
          kept.push([point(from <= 1 ? 0 : from / steps), point(k >= steps - 1 ? 1 : k / steps)]);
          from = null;
        }
      }
      return kept;
    }),
  );
}

/** Résolution telle que la grille reste sous ~40 000 cellules. */
function cellSize(width: number, depth: number): number {
  return Math.max(0.5, Math.ceil(Math.sqrt((width * depth) / 40_000) * 2) / 2);
}

const length = ([a, b]: [Point, Point]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const middle = ([a, b]: [Point, Point]): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** Direction d'un côté, sans sens, en radians de 0 à π. */
const bearing = ([a, b]: [Point, Point]) => (Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI) % Math.PI;

/**
 * Le plus long front : une limite et celles qui la prolongent (parcelles voisines le long de la même
 * voie).
 */
function defaultStreet(edges: readonly [Point, Point][]): number[] {
  const groups = edges.map((main) => {
    const [a, b] = main;
    const [dx, dy] = [(b[0] - a[0]) / length(main), (b[1] - a[1]) / length(main)];
    const off = (p: Point) => Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx);
    return edges.flatMap((e, i) => (off(e[0]) <= 1 && off(e[1]) <= 1 ? [i] : []));
  });
  const total = (group: number[]) => group.reduce((sum, i) => sum + length(edges[i]!), 0);
  return groups.reduce((best, group) => (total(group) > total(best) + 0.5 ? group : best));
}

/** Fond : les limites à peu près parallèles à la voie et les plus éloignées d'elle. */
function rearEdges(edges: readonly [Point, Point][], street: readonly number[]): Set<number> {
  const main = street.reduce((best, i) => (length(edges[i]!) > length(edges[best]!) ? i : best), street[0]!);
  const reference = edges[main]!;
  const distance = (e: [Point, Point]) => segmentPointDistance(middle(e), ...reference);
  const parallel = edges
    .map((e, i) => ({ e, i }))
    .filter(({ e, i }) => {
      const gap = Math.abs(bearing(e) - bearing(reference));
      return !street.includes(i) && Math.min(gap, Math.PI - gap) <= Math.PI / 6;
    });
  const far = Math.max(0, ...parallel.map(({ e }) => distance(e)));
  return new Set(parallel.filter(({ e }) => distance(e) >= far * 0.75).map(({ i }) => i));
}

export function envelopeOf(parcels: readonly Surface[], rules: EnvelopeRules, streetEdges?: readonly number[]): Envelope {
  const boxes = parcels.map(bboxOf);
  const project = projector(Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])));
  const shapes: Parcel[] = parcels.flatMap((g) => polygonsOf(g).map((rings) => ({ ring: rings[0]!.map(project), holes: rings.slice(1).map((r) => r.map(project)) })));
  const edges = outerEdges(shapes);
  const holeEdges = shapes.flatMap((s) => s.holes.flatMap((h) => h.slice(0, -1).map((a, i): [Point, Point] => [a, h[i + 1]!])));
  const chosen = (streetEdges ?? []).filter((i) => edges[i]);
  // Faute d'indication, la voie est la plus longue limite : à corriger à l'écran.
  const street = chosen.length > 0 ? [...chosen] : defaultStreet(edges);
  const rear = rearEdges(edges, street);
  const setbacks = edges.map((_, i) => (street.includes(i) ? rules.setbackStreet : rear.has(i) ? rules.setbackRear : rules.setbackSide));

  const corners = shapes.flatMap((s) => s.ring);
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const cell = cellSize(maxX - minX, maxY - minY);
  const runs: Envelope['runs'] = [];
  let count = 0;
  for (let y = minY + cell / 2; y < maxY; y += cell) {
    let start: number | null = null;
    for (let x = minX + cell / 2; x < maxX + cell; x += cell) {
      const p: Point = [x, y];
      const inside =
        shapes.some((s) => inPolygon(p, [s.ring, ...s.holes])) &&
        edges.every(([a, b], i) => segmentPointDistance(p, a, b) >= setbacks[i]! - 1e-6) &&
        holeEdges.every(([a, b]) => segmentPointDistance(p, a, b) >= rules.setbackSide - 1e-6) &&
        (rules.maxDepth === null || street.some((i) => segmentPointDistance(p, ...edges[i]!) <= rules.maxDepth!));
      if (inside) {
        start ??= x - cell / 2;
        count++;
      } else if (start !== null) {
        runs.push([start, y - cell / 2, x - cell / 2 - start]);
        start = null;
      }
    }
  }
  const parcelArea = parcels.reduce((sum, g) => sum + areaM2(g), 0);
  const buildableArea = count * cell * cell;
  const allowed = rules.footprintRatio === null ? Infinity : rules.footprintRatio * parcelArea;
  const footprint = Math.min(buildableArea, allowed);
  const height = buildableArea > 0 ? Math.max(0, rules.maxHeight) : 0;
  return { parcelArea, cell, runs, edges, streetEdges: street, buildableArea, footprint, height, volume: footprint * height, cappedByRatio: buildableArea > allowed };
}
