// Géoportail de l'urbanisme (GPU), par l'API Carto de l'IGN (sans clé) : commune (RNU), zonage,
// prescriptions, servitudes d'utilité publique et documents qui couvrent une emprise (F-03).
// La recherche porte sur le rectangle englobant de la parcelle : l'URL reste courte, et PostGIS
// recoupe ensuite avec le contour exact.
import { z } from 'zod';

import type { Bbox, Surface } from '../domain/index.ts';
import { type Http, SourceError } from './http.ts';

export const GPU_BASE = 'https://apicarto.ign.fr/api/gpu';
const SOURCE = 'apicarto.ign.fr';

export const GPU_LAYERS = ['zone-urba', 'document', 'prescription-surf', 'prescription-lin', 'prescription-pct', 'assiette-sup-s', 'assiette-sup-l', 'assiette-sup-p'] as const;
export type GpuLayer = (typeof GPU_LAYERS)[number];

export interface GpuFeature {
  properties: Record<string, unknown>;
  geometry: Surface | { type: string; coordinates: unknown } | null;
}

const Collection = z.object({
  features: z.array(
    z.object({
      properties: z.record(z.string(), z.unknown()).nullable(),
      geometry: z.object({ type: z.string(), coordinates: z.unknown() }).nullish(),
    }),
  ),
});

/** Texte d'une propriété ; vide et absent reviennent au même. */
export function text(properties: Record<string, unknown>, ...names: string[]): string | null {
  for (const name of names) {
    const v = properties[name];
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return null;
}

function rectangle([minLon, minLat, maxLon, maxLat]: Bbox): string {
  // Arrondi vers l'extérieur : un rectangle rogné manquerait un point ou une ligne posé sur le bord.
  const down = (v: number) => Math.floor(v * 1e6) / 1e6;
  const up = (v: number) => Math.ceil(v * 1e6) / 1e6;
  const ring = [
    [down(minLon), down(minLat)],
    [up(maxLon), down(minLat)],
    [up(maxLon), up(maxLat)],
    [down(minLon), up(maxLat)],
    [down(minLon), down(minLat)],
  ];
  return JSON.stringify({ type: 'Polygon', coordinates: [ring] });
}

export class Gpu {
  constructor(private readonly http: Http) {}

  private async collection(url: string) {
    const r = await this.http.get({ url, timeoutMs: 15_000 });
    if (r.status !== 200) throw new SourceError(SOURCE, 'unavailable', `Géoportail de l’urbanisme : HTTP ${r.status}`);
    try {
      return Collection.parse(JSON.parse(r.body.toString('utf8'))).features;
    } catch {
      throw new SourceError(SOURCE, 'invalid', 'Géoportail de l’urbanisme : réponse illisible');
    }
  }

  async features(layer: GpuLayer, bbox: Bbox): Promise<GpuFeature[]> {
    const found = await this.collection(`${GPU_BASE}/${layer}?${new URLSearchParams({ geom: rectangle(bbox) })}`);
    return found.map((f) => ({ properties: f.properties ?? {}, geometry: (f.geometry ?? null) as GpuFeature['geometry'] }));
  }

  /** Vrai si la commune est au règlement national d'urbanisme ; `null` si le GPU ne la connaît pas. */
  async isRnu(insee: string): Promise<boolean | null> {
    const found = await this.collection(`${GPU_BASE}/municipality?${new URLSearchParams({ insee })}`);
    const value = found[0]?.properties?.is_rnu;
    return typeof value === 'boolean' ? value : null;
  }
}
