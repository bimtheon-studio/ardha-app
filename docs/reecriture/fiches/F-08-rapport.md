# F-08 · Rapport à remettre au client

> Lot : L8 (exports), première tranche · Statut : `codée`, arbitrages **provisoires**
> Ancien code : non scanné. La demande du 28/12/2026 part des analyses de la réécriture.

## Ce que voit l'utilisateur

Route `/studies/:id/report`, ouverte depuis l'étape « Rapport » de l'étude.

- À l'écran seulement : ce qui manque, « Lancer les analyses incomplètes », la case « Montrer le
  bilan financier » et « Télécharger le PDF ».
- Aperçu à l'écran et PDF : terrain, urbanisme, risques, prix du marché, faisabilité, sources et limites.
  Lecteur visé : le client d'un architecte.

## Comportements

| # | Comportement | Ancien code | Arbitrage | Note |
|---|---|---|---|---|
| 1 | PDF fabriqué par le serveur (worker), la page en est l'aperçu | non scanné | garder | Arbitré le 28/12/2026 |
| 2 | Une donnée absente est écrite dans sa section, jamais remplacée | non scanné | garder | Demande du 28/12/2026 |
| 3 | Un résultat périmé ou en cours n'est pas imprimé | non scanné | provisoire | Évite de remettre un chiffre d'anciennes parcelles |
| 4 | Ouvrir le rapport ne lance aucun calcul | non scanné | provisoire | Le bouton le fait, à la demande |
| 5 | Bilan financier montré par défaut, masquable | non scanné | provisoire | Le choix n'est pas enregistré |
| 6 | Les règles lues par IA sont marquées « à vérifier », avec citation et page | non scanné | garder | |
| 7 | Zone agricole ou naturelle, commune au RNU : avertissement, le calcul reste affiché | non scanné | provisoire | Essai du 28/12/2026 sur trois communes |
| 8 | Prix de terrain négatif : une phrase dit que la marge visée n'est atteinte à aucun prix | non scanné | provisoire | |
| 9 | Moins de 3 ventes : pas de fourchette | non scanné | provisoire | |

## Données

- Aucune source ni table nouvelle : le rapport lit l'étude et les quatre analyses enregistrées.

## Cas limites et bugs connus

- La mise en page est écrite deux fois (page et PDF) : tout ajout au rapport se fait des deux côtés.
- Sans worker, ou au-delà de 30 s, l'API répond 503.
- Le plan des parcelles est dessiné sans fond de carte.

## Tests existants

`src/studies/report-gaps.test.ts`, `test/report.test.ts`, `frontend/src/pages/report.test.tsx`,
`e2e/report.spec.ts`.

## Conception cible

- API : `GET /api/studies/:id/report` et `/report.pdf?balance=0|1` (`src/contracts/report.ts`), sans migration.
- Worker : file `exports`, job `report:pdf`, composé par `src/exports/report-pdf.ts` (pdfkit, police
  Inter Tight). Le fichier passe par le magasin et n'est pas gardé.
- CLI : `report:show <étude> [--json]`, `report:pdf <étude> <fichier> [--no-balance]`.
- Écran : `frontend/src/pages/ReportPage.tsx`.

## Recette

Sur données fictives et réponses enregistrées. Le 28/12/2026, essai sur trois parcelles d'Indre-et-Loire (Tours, Assay, Beaumont-Village) avec des hypothèses fictives ; pas encore sur les communes de référence.

## Écarts assumés

Sans objet tant que l'ancien export n'a pas été scanné.
