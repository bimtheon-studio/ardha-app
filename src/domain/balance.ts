// Bilan promoteur (F-07), en euros hors taxes. Aucun taux réglementaire n'est codé en dur : ceux
// que l'écran propose sont des hypothèses modifiables, affichées comme telles.
export interface BalanceInputs {
  /** Surface de plancher construite, en m². */
  floorArea: number;
  /** Part de la surface de plancher vendable en surface habitable, de 0 à 1. */
  habitableRatio: number;
  /** Prix de vente TTC par m² habitable. */
  salePriceInclVat: number;
  /** Taux de TVA sur les ventes, de 0 à 1. */
  salesVatRate: number;
  /** Coût de construction HT par m² de surface de plancher. */
  buildCostPerM2: number;
  /** Honoraires (maîtrise d'œuvre, bureaux d'études…), en part des travaux. */
  feesRate: number;
  /** Commercialisation, en part des ventes HT. */
  marketingRate: number;
  /** Frais financiers et aléas, en part des autres coûts. */
  financingRate: number;
  /** Frais d'acquisition du terrain, en part de son prix. */
  acquisitionRate: number;
  /** Taxes et frais divers saisis en montant (taxe d'aménagement, raccordements…). */
  otherCosts: number;
  landPrice: number;
  /** Marge visée, en part des ventes HT. */
  targetMarginRate: number;
}

export interface Balance {
  habitableArea: number;
  revenue: number;
  costs: { land: number; acquisition: number; build: number; fees: number; marketing: number; other: number; financing: number; total: number };
  margin: number;
  /** Marge en part des ventes HT ; `null` sans vente. */
  marginRate: number | null;
  /** Prix de terrain maximal qui laisse la marge visée ; négatif : l'opération ne l'atteint à aucun prix. */
  maxLandPrice: number;
}

/** Phrase qui accompagne un prix de terrain négatif, pour qu'il ne se lise pas comme un prix. */
export function balanceWarning({ maxLandPrice }: Pick<Balance, 'maxLandPrice'>): string | null {
  return maxLandPrice < 0 ? 'La marge visée n’est pas atteinte, même avec un terrain gratuit : hypothèses à revoir.' : null;
}

export function balanceOf(i: BalanceInputs): Balance {
  const habitableArea = i.floorArea * i.habitableRatio;
  const revenue = (habitableArea * i.salePriceInclVat) / (1 + i.salesVatRate);
  const build = i.floorArea * i.buildCostPerM2;
  const fees = build * i.feesRate;
  const marketing = revenue * i.marketingRate;
  const land = i.landPrice;
  const acquisition = land * i.acquisitionRate;
  const financing = (land + acquisition + build + fees + marketing + i.otherCosts) * i.financingRate;
  const total = land + acquisition + build + fees + marketing + i.otherCosts + financing;
  const margin = revenue - total;
  // revenu × (1 − marge) = (terrain × (1 + frais) + reste) × (1 + financement)
  const maxLandPrice = ((revenue * (1 - i.targetMarginRate)) / (1 + i.financingRate) - build - fees - marketing - i.otherCosts) / (1 + i.acquisitionRate);
  return {
    habitableArea,
    revenue,
    costs: { land, acquisition, build, fees, marketing, other: i.otherCosts, financing, total },
    margin,
    marginRate: revenue > 0 ? margin / revenue : null,
    maxLandPrice,
  };
}
