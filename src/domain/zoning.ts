// Règles de l'analyse d'urbanisme (F-03) : familles de zones du standard CNIG, parts de surface,
// réunion des zones des parcelles. Les surfaces d'intersection, elles, viennent de PostGIS.

export type ZoneFamilyCode = 'U' | 'AU' | 'A' | 'N';

/** En dessous, c'est un simple contact entre une parcelle et une zone voisine (numérisation). */
export const MIN_ZONE_SHARE = 0.005;

/** Famille d'un `typezone` CNIG : `AUc` et `AUs` sont à urbaniser, `Ah` agricole, `Nh` naturelle. */
export function zoneFamily(typeCode: string | null): ZoneFamilyCode | null {
  const t = (typeCode ?? '').trim().toUpperCase();
  if (t.startsWith('AU')) return 'AU';
  if (t.startsWith('U')) return 'U';
  if (t.startsWith('A')) return 'A';
  if (t.startsWith('N')) return 'N';
  return null;
}

export const ZONE_FAMILY_LABELS: Record<ZoneFamilyCode, string> = {
  U: 'Zone urbaine',
  AU: 'Zone à urbaniser',
  A: 'Zone agricole',
  N: 'Zone naturelle et forestière',
};

export interface ZonePiece {
  key: string;
  areaM2: number;
}

/** Parts d'une parcelle par zone (les morceaux d'une même zone s'ajoutent), la plus grande d'abord. */
export function zoneShares(pieces: readonly ZonePiece[], parcelAreaM2: number): { key: string; areaM2: number; share: number }[] {
  if (parcelAreaM2 <= 0) return [];
  const areas = new Map<string, number>();
  for (const p of pieces) areas.set(p.key, (areas.get(p.key) ?? 0) + p.areaM2);
  return [...areas]
    .map(([key, areaM2]) => ({ key, areaM2, share: Math.min(1, areaM2 / parcelAreaM2) }))
    .filter((z) => z.share >= MIN_ZONE_SHARE)
    .sort((a, b) => b.share - a.share || a.key.localeCompare(b.key));
}

/** « AAAAMMJJ » (ou déjà « AAAA-MM-JJ ») en « JJ/MM/AAAA » ; `null` si ce n'est pas une date. */
export function formatGpuDate(value: string | null): string | null {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(value ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}
