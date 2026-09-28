# Phase 7 — Statistiques Implementation Plan

> Steps use checkbox (`- [x]`) syntax for tracking. Built from the Phase 7
> brief in a cloud session (no phone attached); decisions are in the spec.

**Goal:** Per-caisse, ventes and approvisionnement statistics (totals, ranked breakdowns, monthly charts, who owes / whom we owe) and an Accueil dashboard with each caisse's solde, Total caisses, Créances, Dettes and quick-add buttons — all read from the existing tables.

**Architecture:** One read-only repository, `src/db/stats.ts` (TDD, real SQLite), reusing `listCaisses` / `getCaisse`, `getSiteTotals` and `getSourceTotals` wherever a number also appears on a module screen. `src/features/stats/queries.ts` puts every key under an existing module prefix, so the existing mutations refresh it. Charts in one component (`MoisChart`, the only gifted-charts import), behind an error boundary, on a lazily loaded screen. No schema change.

**Tech Stack:** Expo SDK 57, RN 0.86, TypeScript strict, React Query 5, expo-sqlite; **new native:** `react-native-svg` 15.15.4, `expo-linear-gradient` ~57.0.2 (+ JS `react-native-gifted-charts` 1.4.78) → one dev-client rebuild (shared with Phase 6's).

**Spec:** `docs/superpowers/specs/2026-09-28-phase7-statistiques-design.md`

## Global Constraints

- UI text in French: Statistiques, Caisses / Ventes / Appro., Solde, Entrées, Dépenses, Dépenses par rubrique, Sans rubrique, Autres, Par mois, Total ventes, Total encaissé, Reste à crédit, Qui nous doit le plus, En retard, Par source, De notre société / Hors société, Total achats, Reste à payer, À qui nous devons, Par fournisseur, Sans fournisseur, Par produit, Total caisses, Créances, Dettes, Nouvelle opération, Nouvelle vente, Nouvel approvisionnement, Nouveau crédit.
- Money: whole millimes; sums, shares and bar lengths in `db/stats.ts`; formatting only via `utils/currency.ts`. No `/ 1000` outside it.
- `credits.statut` used as stored (`!= 'solde'`), never recomputed.
- Screens never write SQL.
- Zero data is a state, not an error: every list, chart and total has an empty rendering; a chart is not drawn when all its values are 0.
- `npm test` + `npm run typecheck` (from `app/`) before every commit; commits end with the Co-Authored-By and Claude-Session lines.

## Review Focus

1. **A caisse with only entrées, only dépenses, or nothing** → the breakdown says "Aucune dépense…", the chart shows one series or nothing; no NaN reaches the SVG. Test: stats repository "empty caisse", `MoisChart` all-zero, screen test on an empty database.
2. **A standalone "On nous doit" credit and a sale credit for the same person** → one debtor row with both; Créances on the Accueil = Crédits' "On nous doit" = the debtors' total. Test: repository cross-checks.
3. **A fully paid credit** → in no total, no debtor list. Test: debtors / totals exclude `statut = 'solde'`.
4. **A rubrique merged or renamed while the stats are cached** → the breakdown refreshes. Test: hook test after `mergeRubrique`.
5. **The phone still on the old dev client** → the app opens, the Accueil works; the Statistiques screen shows "Graphique indisponible" where a chart would be. Covered by the lazy screen + `ChartBoundary` (test: a throwing chart).

## File map

| File | Responsibility |
|---|---|
| `app/package.json` | chart deps; Jest transforms `gifted-charts-core` (published as ES modules) |
| `src/utils/currency.ts`, `src/utils/dates.ts` | axis graduations and labels, month names |
| `src/db/stats.ts` + `__tests__/stats.test.ts` | every aggregate |
| `src/features/stats/queries.ts` + `__tests__/queries.test.tsx` | hooks + refresh tests |
| `src/features/stats/{format,MoisChart,MoisTable,Classement,Jauge,ChartBoundary,Carte}.tsx?` | display pieces |
| `src/features/stats/{StatistiquesScreen,CaissesStats,VentesStats,ApproStats}.tsx` | the three views |
| `src/features/accueil/AccueilScreen.tsx` (+ `choixRapide.ts`) | dashboard, quick add |
| `src/navigation/{types,RootNavigator}.ts(x)` | `Statistiques` params, lazy screen |
| `src/features/caisses/CaisseDetailScreen.tsx`, `src/features/ventes/SiteDetailScreen.tsx` | header shortcut |
| `src/theme.ts` | chart colours |
| `src/db/selfTest.ts`, `features/settings/useDatabaseCheck.ts` | 10th check |
| `ARCHITECTURE.md`, `TASKS.md` | R15, open questions, Phase 7 ticks |

---

### Task 1: Chart library and formatting helpers
- [x] `EXPO_OFFLINE=1 npx expo install react-native-svg expo-linear-gradient` (the proxy blocks the Expo API; offline mode reads SDK 57's `bundledNativeModules.json`), `npm i --save-exact react-native-gifted-charts@1.4.78`; Jest `transformIgnorePatterns` = jest-expo's + `gifted-charts-core`. A throwaway probe rendered `BarChart` in Jest with data, empty and all-zero data (no NaN / Infinity).
- [x] Tests then code: `formatDinarsArrondi`, `graduations` (0, tiny, round and odd maxima, ≥ 1 DT steps), `formatMois`, `formatMoisCourt` (the month alone; the chart adds the year), `formatPart`. Commit — "Pick the chart library and format chart axes".

### Task 2: Stats repository (TDD)
- [x] `classement`, `remplirMois` (pure). Caisses: breakdown (sorted, sans rubrique, entrées and other caisses excluded, autres), months (gaps, year boundary), `getResumeCaisses`. Ventes: per site = `getSiteTotals`, total = Σ, months per site / all, debtors (grouped, soldés out, partial by reste, overdue flag, standalone in). Appro: sources = `getSourceTotals`, fournisseur / produit (case-insensitive, latest spelling) / months with and without the source filter, payables. `getTotauxCredits` = `totauxCredits(listCredits())`. Empty database → zeros and empty lists.
- [x] Commit — "Add the statistics queries".

### Task 3: Query hooks
- [x] `features/stats/queries.ts`; hook tests (real SQLite): an entry, a rubrique merge, a sale, a payment and a purchase each refresh the matching stats and Accueil numbers. Commit — "Refresh the statistics with every change".

### Task 4: Chart pieces and the Statistiques screen
- [x] `theme.ts` chart colours; `MoisChart`, `MoisTable`, `Classement`, `Jauge`, `ChartBoundary`; three views; navigation params, lazy `getComponent`, header icons on CaisseDetail / SiteDetail.
- [x] Screen tests: empty database (each empty text), populated database (hand-computed numbers), a throwing chart. Commit — "Show the statistics of the caisses, ventes and approvisionnements".
- [x] Drawn in a browser (react-native-web + headless Chromium, scratch harness outside the repo, real components fed with the repository's output for the hand-computed farm): year missing on the months the chart opens on, month names wrapping in the tables, a site's encaissé / reste line breaking mid-amount — fixed. Commit — "Fix what the rendered statistics showed".

### Task 5: Accueil
- [x] Dashboard + quick add (`choixRapide` pure: none / one / several). Screen test: numbers equal those of the module functions, quick add routes. Commit — "Show the soldes, Total caisses, créances and dettes on the Accueil".

### Task 6: Self-check, bundle, docs
- [x] `runSelfTest` + "Statistiques d'une caisse et des crédits" (10 checks); `npx expo export --platform android`; ARCHITECTURE (R15, tech stack, open question 1 status, new open questions), TASKS (Phase 7 ticks, walkthrough pending). Commit — "Record the Phase 7 decisions and check the statistics on the phone".

### Task 7: Walkthrough on the Galaxy A34 (from the son's computer — this session had no USB device)

Native change → rebuild (also brings Phase 6's modules). Rules as in Phases 2–6: snapshot first, test data named "Test …", everything removed afterwards, every table compared.

- [ ] **Setup:** check out the branch, `cd app && npm ci`; force-stop the app; snapshot the database (`adb exec-out run-as com.gestionferme.app cat files/SQLite/gestion-ferme.db > before.db`, same for `-wal` / `-shm`); `npx expo run:android --device SM_A346E` (installs in place, data kept); Metro in watch mode, `adb reverse tcp:8081 tcp:8081`.
- [ ] **Step 1 — upgrade:** the app opens on the Accueil; Paramètres → "Vérifier la base de données": 10/10, schema v5 (no migration); his caisse "Vigne", site "L0" and rubriques intact.
- [ ] **Step 2 — hand computation:** on the computer, from `before.db`:
  `SELECT c.nom, SUM(t.entree_millimes), SUM(t.depense_millimes), SUM(t.entree_millimes - t.depense_millimes) FROM caisses c LEFT JOIN transactions t ON t.caisse_id = c.id GROUP BY c.id;`
  `SELECT r.nom, SUM(t.depense_millimes) FROM transactions t LEFT JOIN rubriques r ON r.id = t.rubrique_id WHERE t.depense_millimes > 0 GROUP BY t.caisse_id, t.rubrique_id ORDER BY 2 DESC;`
  `SELECT substr(date, 1, 7), SUM(entree_millimes), SUM(depense_millimes) FROM transactions GROUP BY caisse_id, 1;`
  `SELECT type, SUM(montant_total_millimes - montant_paye_millimes), COUNT(*) FROM credits WHERE statut != 'solde' GROUP BY type;`
  `SELECT source, SUM(valeur_millimes) FROM approvisionnements GROUP BY source;` — write the results down.
- [ ] **Step 3 — Accueil:** each caisse's solde = the Caisses tab and the first query; Total caisses = their sum; Créances / Dettes = the Crédits tab's "On nous doit" / "Nous devons" and the credits query; Total ventes / encaissé = the sum of the sites' screens; Total achats = the two Appro. sides. Tap each card: opens its module.
- [ ] **Step 4 — Statistiques, Caisses:** "Vigne": Solde / Entrées / Dépenses, each rubrique's amount and the months = the queries; the chart scrolls, opens on the latest month, no overlapping labels; the chart icon in Vigne's header opens the same view.
- [ ] **Step 5 — empty states:** create "Test caisse vide" and "Test site vide" (no entries): the caisse view says "Aucune dépense…" / "Aucune opération…" (no chart, no crash); the site shows "Aucune vente" in Par site and nothing drawn for its months; Accueil lists the empty caisse at 0,000.
- [ ] **Step 6 — Ventes and Appro.:** "L0" (and the test site) totals = the site screens; debtors = the Crédits list grouped by name; Par source = the Appro. tab's two sides; the source filter changes fournisseur / produit / mois; payables = "Nous devons".
- [ ] **Step 7 — live refresh:** add one dépense of 1,000 DT to "Test caisse vide" with rubrique Divers → the caisse's stats, the Accueil solde and Total caisses move by −1,000 at once; delete it → back.
- [ ] **Step 8 — quick add:** each of the four buttons opens the right form (the caisse / site list when there are several); back out with "Quitter".
- [ ] **Step 9 — clean up:** delete "Test caisse vide" and "Test site vide"; "Vérifier la base de données" 10/10; pull the database and compare every table with `before.db` (only `diagnostic_ping` grows, plus AUTOINCREMENT counters).
- [ ] **Step 10 — record:** TASKS.md Phase 7 on-device item ticked with the numbers compared; open question 1 asked to the farmer ("Total caisses"). Commit — "Complete Phase 7: statistics verified on the Galaxy A34".
