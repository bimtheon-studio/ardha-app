// Dessins de la faisabilité (F-07), en SVG : le plan du terrain, où l'on désigne la voie, et le volume
// constructible en perspective, que l'on fait tourner.
import type { Envelope } from '@domain';
import { type KeyboardEvent, useState } from 'react';

type P3 = [number, number, number];

function frame(points: [number, number][], pad: number) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x, y] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
  return `${x} ${y} ${Math.max(...xs) - x + pad} ${Math.max(...ys) - y + pad}`;
}

export function EnvelopePlan({ envelope, onToggle }: { envelope: Envelope; onToggle?: (edge: number) => void }) {
  // Le nord en haut : l'axe vertical du SVG descend.
  const flip = ([x, y]: readonly [number, number]): [number, number] => [x, -y];
  const corners = envelope.edges.flat().map((p) => flip(p));
  return (
    <svg viewBox={frame(corners, 3)} className="h-72 w-full border" role="group" aria-label="Plan du terrain">
      {envelope.runs.map(([x, y, length], i) => (
        <rect key={i} x={x} y={-y - envelope.cell} width={length} height={envelope.cell} className="fill-primary/25" />
      ))}
      {envelope.edges.map((edge, i) => {
        const [a, b] = [flip(edge[0]), flip(edge[1])];
        const street = envelope.streetEdges.includes(i);
        return (
          <g
            key={i}
            {...(onToggle && {
              role: 'button',
              tabIndex: 0,
              'aria-label': `Limite ${i + 1}`,
              'aria-pressed': street,
              className: 'cursor-pointer',
              onClick: () => onToggle(i),
              onKeyDown: (e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onToggle(i);
                }
              },
            })}
          >
            <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="transparent" strokeWidth={10} vectorEffect="non-scaling-stroke" />
            <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className={street ? 'stroke-primary' : 'stroke-foreground'} strokeWidth={street ? 5 : 1.5} vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </svg>
  );
}

export function EnvelopeVolume({ envelope }: { envelope: Envelope }) {
  const [angle, setAngle] = useState(35);
  const radians = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
  const tilt = 0.55;
  const turn = (x: number, y: number) => [x * cos - y * sin, x * sin + y * cos] as const;
  const project = ([x, y, z]: P3): [number, number] => {
    const [u, v] = turn(x, y);
    return [u, -v * tilt - z * Math.sqrt(1 - tilt * tilt)];
  };
  // Teintes pleines : la transparence des faces superposées effacerait le relief.
  const faces = envelope.runs.flatMap(([x, y, length]) => {
    const h = envelope.height;
    const base: [number, number][] = [[x, y], [x + length, y], [x + length, y + envelope.cell], [x, y + envelope.cell]];
    const normals: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const depth = turn(x + length / 2, y + envelope.cell / 2)[1];
    const sides = normals.flatMap(([nx, ny], i) => {
      // Seules les faces tournées vers l'observateur se voient.
      if (turn(nx, ny)[1] >= -1e-9) return [];
      const [a, b] = [base[i]!, base[(i + 1) % 4]!];
      return [{ depth, order: 0, strength: i % 2 === 0 ? 100 : 75, points: ([[...a, 0], [...b, 0], [...b, h], [...a, h]] as P3[]).map(project) }];
    });
    return [...sides, { depth, order: 1, strength: 40, points: base.map(([px, py]) => project([px, py, h])) }];
  });
  faces.sort((a, b) => b.depth - a.depth || a.order - b.order);
  const ground = envelope.edges.map((e) => e.map(([x, y]) => project([x, y, 0])));
  return (
    <figure className="space-y-2">
      <svg viewBox={frame([...ground.flat(), ...faces.flatMap((f) => f.points)], 3)} className="h-72 w-full border" role="img" aria-label="Volume constructible">
        {ground.map(([a, b], i) => (
          <line key={i} x1={a![0]} y1={a![1]} x2={b![0]} y2={b![1]} className="stroke-foreground" vectorEffect="non-scaling-stroke" />
        ))}
        {faces.map((f, i) => (
          <polygon key={i} points={f.points.map((p) => p.join(',')).join(' ')} style={{ fill: `color-mix(in srgb, var(--color-primary) ${f.strength}%, white)` }} />
        ))}
      </svg>
      <label className="flex items-center gap-2 text-sm print:hidden">
        Tourner
        <input type="range" min={0} max={359} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="flex-1" />
      </label>
    </figure>
  );
}
