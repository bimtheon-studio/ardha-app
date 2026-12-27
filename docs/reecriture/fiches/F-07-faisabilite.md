# F-07 · Faisabilité : bilan et volume 3D

> Lot : L7 · Statut : `scannée` (périmètre arbitré le 27/12/2026 : « bilan et volume 3D »)
> Ancien code : `bimtheon-studio/bimtheon-ardha` @ `e772f8c`

## Comportements

| # | Comportement | Ancien code | Arbitrage | Note |
|---|---|---|---|---|
| 1 | Volume constructible en 3D depuis la parcelle et les règles | `src/utils/envelope/buildEnvelope.ts` | garder (27/12) | réécrit dans `src/domain/envelope.ts` |
| 2 | Reculs voie / limites / fond ; voie = plus longue limite | `buildEnvelope.ts` (`classifyEdges`) | à confirmer | proposé : la voie se choisit sur le plan |
| 3 | Emprise au sol maximale, bande constructible | `buildEnvelope.ts` | garder (27/12) | l'emprise réduit la surface retenue, pas la forme |
| 4 | Prospects (« D ≥ H/2 ») et gabarits | `buildEnvelope.ts` (`prospectHeightCap`) | à confirmer | proposé : reporter |
| 5 | Sans règle connue : emprise 70 %, hauteur 12 m, en silence | `Faisabilite.tsx` (`load`) | à confirmer | proposé : abandonner, l'utilisateur saisit |
| 6 | Bilan : postes détaillés (foncier, travaux, honoraires, divers) | `types/bpv1Types.ts` | à confirmer | proposé : simplifier en une douzaine d'hypothèses |
| 7 | Grille de lots, trésorerie, sensibilité, variantes, PDF | `components/faisabilite/*` | reporter (27/12) | |
| 8 | Surcoûts « risques » en €/m² fixés dans le code | `Faisabilite.tsx` (`load`) | à confirmer | proposé : abandonner |
| 9 | Taxe d'aménagement à 5 % et valeurs forfaitaires codées | `Faisabilite.tsx:520` | à confirmer | proposé : montant saisi |

## Défauts de l'ancien calcul, à ne pas reprendre

- La surface habitable des lots égale la surface de plancher : les recettes sont surévaluées.
- Sans lot, les ventes sont `surface × prix × 1,2`, alors que les prix relevés (DVF, ECLN) sont déjà TTC.
- La marge compare des montants TTC.

## Conception cible

- Domaine : `envelope.ts` (grille de cellules), `balance.ts` (tout en HT, TVA sur ventes déduite du prix TTC).
- Hypothèses par défaut proposées, modifiables à l'écran : habitable 82 % de la surface de plancher,
  honoraires 12 % des travaux, commercialisation 4 % des ventes, financier et aléas 5 %, frais
  d'acquisition 7,5 %, marge visée 10 % des ventes HT, TVA 20 %. **Non vérifiées : à confirmer.**
- Le coût de construction au m² est toujours saisi.

## Recette

À faire.
