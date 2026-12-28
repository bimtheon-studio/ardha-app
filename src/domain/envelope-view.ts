// Volume constructible vu en perspective (F-07) : les faces à dessiner, de la plus lointaine à la
// plus proche. Servi à l'écran (SVG) et au PDF du rapport.
import type { Envelope } from './envelope.ts';
import type { Point } from './geometry.ts';

export interface VolumeFace {
  points: Point[];
  /** Part de la couleur principale, en %, mêlée au blanc. */
  strength: number;
}

const TILT = 0.55;

export function volumeView(envelope: Envelope, angle: number): { ground: [Point, Point][]; faces: VolumeFace[] } {
  const radians = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
  const turn = (x: number, y: number) => [x * cos - y * sin, x * sin + y * cos] as const;
  const project = (x: number, y: number, z: number): Point => {
    const [u, v] = turn(x, y);
    return [u, -v * TILT - z * Math.sqrt(1 - TILT * TILT)];
  };
  // Teintes pleines : la transparence des faces superposées effacerait le relief.
  const faces = envelope.runs.flatMap(([x, y, length]) => {
    const h = envelope.height;
    const base: Point[] = [[x, y], [x + length, y], [x + length, y + envelope.cell], [x, y + envelope.cell]];
    const normals: Point[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const depth = turn(x + length / 2, y + envelope.cell / 2)[1];
    const sides = normals.flatMap(([nx, ny], i) => {
      // Seules les faces tournées vers l'observateur se voient.
      if (turn(nx, ny)[1] >= -1e-9) return [];
      const [a, b] = [base[i]!, base[(i + 1) % 4]!];
      return [{ depth, order: 0, strength: i % 2 === 0 ? 100 : 75, points: [project(...a, 0), project(...b, 0), project(...b, h), project(...a, h)] }];
    });
    return [...sides, { depth, order: 1, strength: 40, points: base.map(([px, py]) => project(px, py, h)) }];
  });
  faces.sort((a, b) => b.depth - a.depth || a.order - b.order);
  return {
    ground: envelope.edges.map(([a, b]): [Point, Point] => [project(...a, 0), project(...b, 0)]),
    faces: faces.map(({ points, strength }) => ({ points, strength })),
  };
}
