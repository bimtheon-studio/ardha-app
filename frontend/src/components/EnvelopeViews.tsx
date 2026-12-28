// Dessins de la faisabilité (F-07), en SVG : le plan du terrain, où l'on désigne la voie, et le volume
// constructible en perspective, que l'on fait tourner.
import { type Envelope, volumeView } from '@domain';
import { type KeyboardEvent, useState } from 'react';

function frame(points: readonly (readonly [number, number])[], pad: number) {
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
  const { ground, faces } = volumeView(envelope, angle);
  return (
    <figure className="space-y-2">
      <svg viewBox={frame([...ground.flat(), ...faces.flatMap((f) => f.points)], 3)} className="h-72 w-full border" role="img" aria-label="Volume constructible">
        {ground.map(([a, b], i) => (
          <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="stroke-foreground" vectorEffect="non-scaling-stroke" />
        ))}
        {faces.map((f, i) => (
          <polygon key={i} points={f.points.map((p) => p.join(',')).join(' ')} style={{ fill: `color-mix(in srgb, var(--color-primary) ${f.strength}%, white)` }} />
        ))}
      </svg>
      <label className="flex items-center gap-2 text-sm">
        Tourner
        <input type="range" min={0} max={359} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="flex-1" />
      </label>
    </figure>
  );
}
