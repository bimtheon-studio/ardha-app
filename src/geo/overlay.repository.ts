// Recoupement d'un contour de parcelle avec des géométries reçues d'une source (F-03) : surface
// commune (géodésique) et simple contact. Une requête, sans table ni fonction à nous.
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';

import { DB, type Db } from '../db/db.ts';

export interface Overlap {
  intersects: boolean;
  areaM2: number;
}

@Injectable()
export class OverlayRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Un résultat par géométrie, dans l'ordre reçu. */
  async overlaps(parcel: object, others: readonly object[]): Promise<Overlap[]> {
    if (others.length === 0) return [];
    const r = await this.db.execute<{ intersects: boolean; area: number }>(sql`
      SELECT ST_Intersects(p.g, o.g) AS intersects,
             COALESCE(ST_Area(ST_CollectionExtract(ST_Intersection(p.g, o.g), 3)::geography), 0)::float8 AS area
      FROM (SELECT ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(parcel)}), 4326)) AS g) AS p,
           jsonb_array_elements(${JSON.stringify(others)}::jsonb) WITH ORDINALITY AS e(geometry, position),
           LATERAL (SELECT ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(e.geometry::text), 4326)) AS g) AS o
      ORDER BY e.position
    `);
    return r.rows.map((row) => ({ intersects: row.intersects, areaM2: row.area }));
  }
}
