// Plan des parcelles d'une étude, en SVG et sans fond de carte : il s'imprime tel quel. Nord en haut.
import { projector, bboxOf, polygonsOf, type Surface, unionBbox } from '@domain';

export function ParcelPlan({ parcels }: { parcels: { id: string; label: string; geometry: Surface }[] }) {
  const box = unionBbox(parcels.map((p) => bboxOf(p.geometry)));
  if (!box) return null;
  const project = projector(box[0], box[1]);
  const [width, height] = project([box[2], box[3]]);
  const pad = Math.max(width, height) * 0.05;
  const size = Math.max(width, height) / 28;
  return (
    <figure className="space-y-1">
      <svg viewBox={`${-pad} ${-height - pad} ${width + 2 * pad} ${height + 2 * pad}`} className="h-64 w-full border" role="img" aria-label="Plan des parcelles">
        {parcels.map((p) => {
          const rings = polygonsOf(p.geometry).flatMap((polygon) => polygon.map((ring) => ring.map(project)));
          const outer = rings[0]!;
          const cx = outer.reduce((s, q) => s + q[0], 0) / outer.length;
          const cy = outer.reduce((s, q) => s + q[1], 0) / outer.length;
          return (
            <g key={p.id}>
              <path d={rings.map((r) => `M${r.map(([x, y]) => `${x},${-y}`).join('L')}Z`).join('')} fillRule="evenodd" className="fill-primary/15 stroke-primary" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              <text x={cx} y={-cy} textAnchor="middle" dominantBaseline="middle" fontSize={size} className="fill-foreground">
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="text-xs text-muted-foreground">
        Plan indicatif tiré du cadastre, nord en haut : environ {Math.round(width)} × {Math.round(height)} m.
      </figcaption>
    </figure>
  );
}
