// Ce que le calcul de faisabilité (F-07) ne voit pas : une zone ou un régime où construire est en
// principe interdit. Le volume et le bilan se calculent quand même, l'avertissement les accompagne.
type ZoneFamily = 'U' | 'AU' | 'A' | 'N';

const RESTRICTED: Partial<Record<ZoneFamily, string>> = { A: 'agricole', N: 'naturelle' };

export function constructibilityWarnings(
  zones: readonly { label: string; family: ZoneFamily | null }[],
  communes: readonly { code: string; name: string | null; rnu: { status: 'ok'; data: boolean } | { status: 'unavailable' } }[],
): string[] {
  const warnings = zones.flatMap((z) => {
    const kind = z.family && RESTRICTED[z.family];
    return kind
      ? [`Zone ${z.label} ${kind} : une construction neuve d’habitation y est en principe interdite, sauf exceptions du règlement. Le calcul de faisabilité n’en tient pas compte.`]
      : [];
  });
  for (const c of communes) {
    if (c.rnu.status !== 'ok' || !c.rnu.data) continue;
    warnings.push(
      `${c.name ?? c.code} relève du règlement national d’urbanisme (pas de PLU) : hors des parties déjà urbanisées, construire est en principe interdit (article L. 111-3 du code de l’urbanisme). À confirmer par un certificat d’urbanisme.`,
    );
  }
  return warnings;
}
