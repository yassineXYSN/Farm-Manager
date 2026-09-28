# Phase 7 — Statistiques: design

Written 2026-09-28 from the Phase 7 brief (`PHASE7_PROMPT.md`), which set the
scope and the build order and asked for the charting library to be picked in
this phase. Not yet reviewed by the son: every decision below is a label,
a layout or a read-only query (no schema change), so any of them can be
changed later without touching his data. Source requirements: `TASKS.md` →
Phase 7, `ARCHITECTURE.md` (data model, "Navigation / screens map", open
question 1). Follows the Phase 2–6 designs for navigation, shared components,
query invalidation and testing.

## Goal

Everything the farmer typed in Phases 2–5 already holds the answers his
Excel footers tried to give ("Répartition des dépenses", "TOTAL CAISSES",
"Total en dinars"). Phase 7 shows them: where each caisse's money went by
rubrique and by month, what each site sold and collected and who still owes
for it, what was bought from whom, and on the Accueil the few numbers he
looks at every day — each caisse's solde, what is owed to us and what we owe.

Success = on the Galaxy A34, with the data already on the phone: every stats
view opens, its numbers match a hand computation from the tables, an empty
caisse and an empty site show "nothing yet" instead of crashing, the Accueil
agrees with the Caisses, Ventes, Approvisionnement and Crédits screens, and
every table is unchanged afterwards (no test data left behind).

## Decisions

| Topic | Decision |
|---|---|
| Charting library | **`react-native-gifted-charts` 1.4.78** (MIT), drawn with **`react-native-svg` 15.15.4**, plus **`expo-linear-gradient` ~57.0.2**, which its bar charts load at import (it throws without a gradient package). Both are SDK 57's own versions (`bundledNativeModules.json`). Rejected: `victory-native` 42 — also SDK 57-compatible (Skia 2.6.2 is in range), but it needs Skia, Reanimated 4 + worklets (a Babel plugin for the whole app) and Gesture Handler: four native modules and several Mo of Skia in the APK for a few bar charts, and Skia needs its own mocks in Jest. Recorded as decision **R15**. |
| Rebuild | Two small native modules → **one dev-client rebuild**, the same one Phase 6 is still waiting for. Until then the phone may run this code on the old client: the Statistiques screen is loaded only when opened (`getComponent`), the Accueil draws no chart, and each chart sits behind an error boundary — worst case, "Graphique indisponible" where the chart would be, the numbers still shown. |
| Where | Statistiques stays a screen above the tabs, as built in Phase 0: a "Statistiques" button on the Accueil, a chart icon in a caisse's header (that caisse's stats) and in a site's header (the ventes, that site's months). Not a sixth tab: five already fill the bar ("Approvisionnement" is shortened to "Appro." there). |
| One screen, three views | A switch at the top: **Caisses / Ventes / Appro.** |
| Period | Everything recorded. He restarts his books each season (R2), so that is the season. No date filter in this phase — asked as an open question. |
| Rubrique breakdown | **Ranked bars, not a pie**: a caisse can use 30 rubriques and a pie is unreadable past ~6 slices; bars in one colour, each row with the rubrique, its amount and its share. Dépenses only (his project caisses have no entrées; the funding caisse is all "Alimentation caisse"). Entries without a rubrique are a "Sans rubrique" row. The 8 largest, then one "Autres (n rubriques)" row. |
| Monthly trend | A gifted-charts bar chart: every month from the first entry to the last, empty months at 0; scrolls sideways and opens on the latest months. A caisse shows **Entrées** and **Dépenses** side by side when it has both (with a legend), one series otherwise. Under every chart, **a table of the months** with the exact amounts — the chart shows the shape, the table the numbers. Y axis in whole dinars on round steps ("0 · 5 000 · 10 000"); the table says "Montants en dinars (DT)" once. |
| Colours | Entrées / ventes **`#1baf7a`** (green), dépenses / achats **`#eb6834`** (orange), checked with the dataviz palette validator on the white card: colour-blind separation ΔE 9.2 (≥ 8). The app's own green / red pair fails that check (ΔE 6.5 for deuteranopia) so it is not used for bars; text keeps the app's colours. The green is below 3:1 on white, hence the tables. |
| Ventes per site | For each site: **Total ventes**, then **Total encaissé**, then **Reste à crédit** — `getSiteTotals`, the site screen's own function — and a bar filled with what was collected, the rest of it (light green) what is still owed. |
| Top debtors | **"Qui nous doit le plus"**: every open or partly paid client credit — sales on credit and standalone "On nous doit" credits — added up per person, largest first, with "En retard" when one of them is past due. The 8 largest, then "Autres". Its total is the Accueil's Créances and the Crédits screen's "On nous doit". |
| Payables | **"À qui nous devons"**: the same for fournisseur credits (purchases and standalone "Nous devons"). Total = Dettes. |
| Approvisionnement | **Par source**: De notre société / Hors société, Total achats and Reste à payer each (`getSourceTotals`, the Appro. screen's own). Then a filter **Tout / De notre société / Hors société** above **Par fournisseur** ("Sans fournisseur" for a cash purchase with no name), **Par produit** (the same product in any capitalisation counted once, under its latest spelling) and **Par mois**. |
| Accueil | Cards, top to bottom: **Caisses** (each caisse's solde, then **Total caisses**), **Crédits** (**Créances** · on nous doit, **Dettes** · nous devons, each with "n en retard" when any), **Ventes** (Total ventes, Total encaissé), **Approvisionnement** (Total achats); quick-add buttons **Nouvelle opération**, **Nouvelle vente**, **Nouvel approvisionnement**, **Nouveau crédit**; **Statistiques**. Each card opens its module. |
| Total caisses | The sum of every caisse's solde — the `Caisse` sheet footer's "TOTAL CAISSES" — under the list, captioned "Somme des soldes de toutes les caisses". Built as open question 1 describes it; **still to confirm with the farmer** (is it the figure he watches?). |
| Quick add | Opération / vente: straight to the form when there is one caisse / site, a "Dans quelle caisse ?" / "Pour quel site ?" list when there are several, the new caisse / site form when there is none. Approvisionnement opens on "De notre société" (the form switches side). Crédit opens the standalone credit form. |
| Words | Glossary words as in the other screens: Solde, Entrées, Dépenses, Rubrique, Total ventes, Total encaissé, Reste à crédit, Total achats, Reste à payer, Fournisseur. "Créances" and "Dettes" (the brief's words) are shown with R9's "on nous doit" / "nous devons" so the two screens read alike. |
| Money | Every sum, share and bar length is computed in `db/stats.ts`; screens only format (`utils/currency.ts`). Chart values are millimes; the axis labels come from `currency.ts`. |
| Schema | None. No migration, no table. |

## Data layer — `src/db/stats.ts` (TDD, real SQLite)

Numbers shown in two places come from the same function, so they cannot
disagree: the caisse soldes from `listCaisses` / `getCaisse` (the caisse
screens' own), the site totals from `getSiteTotals`, the source totals from
`getSourceTotals`.

- `Part` = `{ cle, nom: string | null, totalMillimes, nb, part, echelle }`:
  `part` = share of the total (0–1, for "23 %"), `echelle` = size against the
  largest row (0–1, for the bar length).
- `classement(rows, limite = 8)` → `{ lignes: Part[], autres: { nb,
  totalMillimes, part } | null, totalMillimes }` (pure, exported for tests).
- `remplirMois(rows)` → every month from the first to the last, missing ones
  at 0 (pure).

Caisses:
- `getCaisseStats(db, caisseId)` → `{ caisse: CaisseResume, rubriques:
  Classement, mois: { mois: 'YYYY-MM', entreesMillimes, depensesMillimes }[] }`
  or null for a deleted caisse.
- `getResumeCaisses(db)` → `{ caisses: CaisseResume[], totalSoldeMillimes }`.

Ventes:
- `getVentesStats(db)` → `{ sites: (SiteTotals & { id, nom, nbVentes,
  partEncaisse })[], total: SiteTotals }` (per site `getSiteTotals`; total =
  their sum).
- `ventesParMois(db, siteId | null)` → `{ mois, montantMillimes }[]`.
- `getDebiteurs(db, today)` → `Classement` of persons, each with
  `nbCredits` and `enRetard`.

Approvisionnement:
- `getAchatsParSource(db)` → `{ interne, externe, total }` (`SourceTotals`).
- `getAchatsStats(db, source | null)` → `{ fournisseurs, produits: Classement,
  mois: { mois, montantMillimes }[] }`.
- `getCrediteurs(db, today)` → as `getDebiteurs`, type fournisseur.

Crédits:
- `getTotauxCredits(db, today)` → `{ creancesMillimes, dettesMillimes,
  nbCreances, nbDettes, nbCreancesEnRetard, nbDettesEnRetard }` over the
  credits whose `statut` is not `solde` (the stored column, as the brief asks).

## Formatting (pure, tested)

- `utils/currency.ts`: `formatDinarsArrondi(millimes)` → "12 500" (whole
  dinars, for axes); `graduations(maxMillimes, sections)` → `{ maxMillimes,
  pasMillimes, libelles }` on round steps of whole dinars (1, 2, 2,5, 5 × 10ⁿ).
- `utils/dates.ts`: `formatMois('2026-09')` → "Septembre 2026",
  `formatMoisCourt('2026-09')` → "sept." — under a bar, the year on a second
  line for the first month, each January and the last (the chart opens on the
  last months, which must say their year).
- `features/stats/format.ts`: `formatPart(0.234)` → "23 %", "< 1 %" for a
  tiny share, "0 %" for none.

## Screens

All text in French, same theme and components.

1. **Statistiques** — `SegmentedSwitch` Caisses / Ventes / Appro.; a
   `ScrollView` of cards, pull-to-refresh.
   - **Caisses**: a chip per caisse (the one opened from, else the first).
     Card: **Solde** (large, red when negative), Entrées, Dépenses, number of
     opérations. **Dépenses par rubrique**: ranked bars; empty → "Aucune
     dépense dans cette caisse.". **Par mois**: chart + table; empty →
     "Aucune opération dans cette caisse.". No caisse → "Aucune caisse" /
     "Créez une caisse pour voir ses statistiques.".
   - **Ventes**: **Tous les sites** card (Total ventes, Total encaissé, Reste à
     crédit). **Par site**: one row per site (tap → the site), its three
     totals and its bar; a site with no sale says "Aucune vente". **Ventes par
     mois**: chips "Tous les sites" + each site, chart + table. **Qui nous doit
     le plus**: ranked rows (name, reste, "2 crédits", red "En retard" with an
     alert icon), "Voir les crédits" → Crédits tab; none → "Personne ne nous
     doit rien.". No site → "Aucun site de vente".
   - **Appro.**: **Par source** (two rows, Total achats and Reste à payer
     each, and their share). **À qui nous devons** (as above; none → "Nous ne
     devons rien."). Filter Tout / De notre société / Hors société, then **Par
     fournisseur**, **Par produit**, **Par mois**. Nothing bought →
     "Aucun approvisionnement".
2. **Accueil** — as in Decisions; pull-to-refresh; no caisse → the Caisses
   card says "Aucune caisse" with "Créer une caisse".
3. **CaisseDetail / SiteDetail** — a chart icon ("Statistiques de la caisse" /
   "du site") next to the pencil.

Components (`src/features/stats/`): `MoisChart` (the only gifted-charts
import: bars ≤ 24 dp, 4 dp rounded tops, solid hairline grid, legend for two
series, nothing drawn when every month is 0), `MoisTable`, `Classement`
(ranked rows), `Jauge` (collected / total), `ChartBoundary`.

## Queries — `src/features/stats/queries.ts`

Keys sit under the existing module prefixes, so every mutation that already
refreshes a module refreshes its statistics too, with no change to the
existing hooks: caisse stats and the Accueil's caisses under `['caisses', …]`
(entries, caisses and rubriques — rename, merge and delete included — all
invalidate it), ventes stats under `['ventes', …]`, purchase stats under
`['approvisionnements', …]`, debtors, payables and credit totals under
`['credits', …]` (every sale, purchase, credit and payment mutation
invalidates it). The debtor / payable / credit-total keys include today's
date, so "en retard" follows the calendar.

## Testing

- **Repository (TDD)** on fixtures whose expected numbers are written out by
  hand in the test, plus cross-checks that must hold on any data: rubrique
  rows + autres = Dépenses of `getCaisse`; months sum to the caisse's
  Entrées / Dépenses; per-site stats = `getSiteTotals`, sites sum to the total;
  debtors total = `getTotauxCredits().creances` =
  `totauxCredits(listCredits())` (the Crédits screen); payables likewise;
  source totals = `getSourceTotals`; fournisseurs, produits and months each
  sum to Total achats; soldé credits and other caisses / sites never leak in;
  empty caisse / site / database → empty lists and zeros, never null sums.
- **Pure**: `classement`, `remplirMois` (gaps, year boundary), `graduations`,
  `formatDinarsArrondi`, `formatMois*`, `formatPart`.
- **Hooks (real SQLite)**: an entry added, a rubrique merged, a sale, a
  payment and a purchase each refresh the stats and the Accueil numbers.
- **Screens (real SQLite, charts rendered)**: Statistiques and Accueil on an
  empty database (every empty text, no crash) and on a populated one (the
  hand-computed numbers on screen, the Accueil equal to the module screens);
  a chart that throws shows "Graphique indisponible".
- **Self-check on the phone**: 9 → 10 checks, "Statistiques d'une caisse et
  des crédits" — the breakdown, the months and the credit totals on the
  scratch database, with the phone's own SQLite.
- **Bundle**: `npx expo export --platform android` (Hermes bytecode).
- **Device**: walkthrough on the A34 (see the plan), snapshot before,
  table-by-table comparison after.

## Out of scope

A date or season filter; entrées per apporteur and the partners' split (open
question 2); feeding a caisse from the ventes (open question 5); exporting the
statistics (Phase 8's Excel export); a per-person credit screen; charts on
the Accueil.
