# F-03 · Urbanisme (chaîne PLU)

> Lot : L3 · Statut : première tranche `codée`, **recette partielle** (arbitrages provisoires, à confirmer)
> Ancien code : `bimtheon-studio/bimtheon-ardha` @ `e772f8c`

## Ce que voit l'utilisateur

Depuis son étude, l'étape **Urbanisme** ouvre une page qui se calcule à la première visite : les zones
du document d'urbanisme qui couvrent ses parcelles, leur part, le lien vers le règlement officiel, les
prescriptions, les servitudes d'utilité publique, les documents du Géoportail de l'urbanisme (GPU) et,
le cas échéant, le règlement national d'urbanisme (RNU).

## Comportements

Les arbitrages sont **proposés par le développeur** et appliqués à la première tranche, faute de
réponse : ils sont à confirmer.

| # | Comportement | Ancien code | Arbitrage (provisoire) | Note |
|---|---|---|---|---|
| 1 | Zones de chaque parcelle avec leur part de surface | `supabase/functions/urbanisme/index.ts` (échantillonnage 120×120) | simplifier | surface exacte par PostGIS ; parts sous 0,5 % ignorées (bord de numérisation) |
| 2 | Lien vers le règlement écrit | idem, `urlfic` seul, jamais déduit de `nomfic` | garder | seuls les liens `http(s)` ; sinon le nom du fichier et la page du document |
| 3 | Documents applicables et lien GPU | idem | garder | |
| 4 | RNU | idem, `is_rnu` faux dès qu'une zone existe | simplifier | ici la commune fait foi, affichée à côté des zones |
| 5 | Prescriptions surfaciques, linéaires, ponctuelles | `src/hooks/useGPUAPI.ts` | garder | une surface doit mordre d'au moins 1 m² |
| 6 | Servitudes d'utilité publique (assiettes) | idem | simplifier | actes et générateurs reportés |
| 7 | Informations (`info-*`), secteurs de carte communale | idem | reporter | |
| 8 | Destinations autorisées ou interdites (codes CNIG) | `_shared/cnig-destinations.ts` | reporter | |
| 9 | Règles extraites du règlement (hauteur, emprise, recul…) par modèle | `supabase/functions/analyze-zone-rules` | **à décider** | question 1 |
| 10 | OAP, couches sur la carte, contrat servi à Rhyzom | `urbanisme` `POST /zonage` | reporter | Rhyzom reste sur l'ancien service |

## Règles métier

- Familles de zones du standard CNIG, lues sur `typezone` : U, AU (dont AUc, AUs), A (dont Ah), N.
- Une source muette donne « indisponible » (DT-34). Elle ne vaut jamais « aucune zone » ni « aucune
  règle ».
- Une liste vide ne prouve pas l'absence de servitude : l'écran le dit.
- Information indicative ; renvoi au certificat d'urbanisme (Code de l'urbanisme, art. L. 410-1).

## Données

- **Source** : API Carto de l'IGN, module GPU (`https://apicarto.ign.fr/api/gpu`), sans clé, Licence
  ouverte 2.0. Interrogée à la demande, sur le rectangle englobant de chaque parcelle.
- **Écrit** : `study_analyses`, type `zoning` (DT-33). Aucune table de référence dans cette tranche ;
  `zonage_version`, `zone`, `reglement_segment` et `regle` (PLAN §4) restent à faire avec les règles.

## Cas limites et bugs connus

- L'ancienne application enregistrait l'archive ZIP du GPU comme si elle était un PDF
  (`docs/plu-analysis-audit.md`) : l'extraction des règles devra partir des PDF du règlement écrit,
  une fois l'archive dépaquetée.
- Commune sans document publié sur le GPU : « aucune zone publiée », avec renvoi à la mairie.

## Tests existants

Rien à porter tel quel. Écrits ici : `src/domain/zoning.test.ts`, `src/sources/gpu.test.ts`,
`src/cli/zoning.commands.test.ts`, `test/zoning.test.ts`, `frontend/src/pages/zoning.test.tsx`.

## Conception cible

- API : `GET` et `POST /api/studies/:id/zoning`. Job `study:analyze-zoning`.
- CLI : `zoning:analyze <étude> [--inline] [--force]`, `zoning:show <étude>`.
- Écran : `/studies/:id/urbanism`.

## Recette

Le 26/12/2026, en CLI, sur les réponses réelles de l'API Carto (enregistrées dans `fixtures/http`) :

| Parcelle | Zone | Règlement | Prescriptions | Servitudes |
|---|---|---|---|---|
| Maisons-Alfort AY 96 et 97 | UA (PLUi, 12/12/2023) | fichier nommé, pas de lien | 3 | AC1, PM1 |
| Annecy AS 71 (18 rue de Morette) | Uac2 (PLUi, 18/12/2025) | lien du Grand Annecy | 4 | PM1 |
| Tours DT 5 | US (PSMV, 06/02/2014) | fichier nommé, pas de lien | 6 | AC4, PM1 |
| Beaumont-Village ZX 47 | aucune (RNU) | sans objet | 0 | I7 |

**Reste à faire** : comparer à l'œil avec le Géoportail de l'urbanisme (en maintenance ce soir-là),
recetter l'écran sur téléphone avec le porteur du produit. L'e2e passe (AY 96 et 97).

Constaté : l'API laisse souvent `urlfic` vide. Le PDF nommé par `nomfic` est alors servi par la
Géoplateforme (`data.geopf.fr/annexes/gpu/documents/<partition>/<document>/<fichier>`), sans passer par
l'API de fichiers du Géoportail. Vérifié le 26/12/2026 sur Maisons-Alfort (1 841 pages, texte lisible),
Tours (77 pages) et Annecy (dont le `urlfic`, un site du Grand Annecy, reste préféré).

## Écarts assumés

Des faits seulement : aucune règle n'est interprétée tant que la question 1 n'est pas tranchée.

## Questions au porteur du produit

1. **Comment extraire les règles** du règlement écrit : modèle de langage avec citation vérifiée,
   saisie assistée, extracteur tiers, ou plusieurs ?
2. Les arbitrages provisoires 1 à 10 conviennent-ils ?
