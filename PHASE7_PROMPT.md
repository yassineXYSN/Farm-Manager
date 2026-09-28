You're picking up an existing project called "Gestion Ferme" — a mobile app
(React Native + Expo, TypeScript) replacing a Tunisian farmer's Excel-based
bookkeeping for farm spending, sales and supplier credit. You have no memory
of prior work on this app; everything you need is in this repo. Read these
three files in full, in this order, before doing anything else:

1. `CLAUDE.md` — durable project context: locked technical decisions
   (Expo custom dev client, 100% local SQLite storage, on-device OCR,
   French UI), and a domain glossary of French farm-bookkeeping terms
   (caisse, rubrique, solde, à crédit, etc.) that the UI must use exactly —
   don't translate these to generic English equivalents.
2. `ARCHITECTURE.md` — read **"Data model"** in full (it's the source of
   truth for every table and column you'll be aggregating: `transactions`,
   `ventes`, `approvisionnements`, `credits`, `paiements_credit`) and
   **"Navigation / screens map"**, which places Statistiques as its own tab
   plus an Accueil/Dashboard that pulls headline numbers from it. Also skim
   "Resolved decisions" (R1–R14) so you don't re-litigate settled product
   calls, and "Open questions / assumptions" — in particular **open
   question #1 ("Funding caisse vs project caisses")**, which explicitly
   names a consolidated "Total caisses" figure on the Accueil dashboard as
   a Phase 7 deliverable to confirm with the farmer, not just build blind.
3. `TASKS.md` — the phased build plan. Phases 0 through 6 are complete and
   checked off (`[x]`): scaffolding, the SQLite data layer, four full
   modules (Caisses, Ventes, Approvisionnement, Crédits unifiés), and
   invoice scanning (OCR). Two Phase 6 items are intentionally still open —
   real Tunisian invoice tuning and an on-device walkthrough on the user's
   Samsung Galaxy A34 — both blocked on the son having physical access to
   the phone again, not a defect; don't try to close them in this phase.
   You are starting **Phase 7 — Statistiques**, the first unchecked phase.

Also check `docs/superpowers/specs/` and `docs/superpowers/plans/` — one
spec + one plan per completed phase (Phases 2, 3, 5, 6). Follow the same
pattern here: write a spec, then an implementation plan, then build. Don't
invent a different process.

## Phase 7 scope, in order

Phase 7 has no new tables or input screens — every number it shows is
derived from data the earlier phases already collect. Build in this order:

1. **Charting library.** `ARCHITECTURE.md` → "Tech stack" names
   `react-native-gifted-charts` or `victory-native` as candidates but hasn't
   picked one; pick one now (check current Expo SDK 57 compatibility first)
   and record the choice as a new resolved decision in `ARCHITECTURE.md`.
2. **Per-caisse stats.** For each caisse: total entrées, total dépenses,
   solde, an expense breakdown by rubrique (pie or bar), and a monthly
   trend. All computed from `transactions`, grouped/summed in the
   repository layer (screens don't do raw SQL, per existing convention).
3. **Ventes stats.** Per site: total ventes, total encaissé (same formula
   already used on the site screen — see "Data model" notes), outstanding
   client credit, and a top-debtors list (from `credits` where
   `type='client'`).
4. **Approvisionnement stats.** Spend by source (interne/externe), by
   fournisseur, by produit, a monthly trend, and outstanding payables (from
   `credits` where `type='fournisseur'`).
5. **Accueil/Dashboard.** Pull the headline numbers from the above onto one
   screen: solde per caisse plus the consolidated "Total caisses" figure
   flagged in open question #1, total créances (owed to us) and total
   dettes (owed by us) from `credits`, quick-add buttons. Since the
   consolidated total is explicitly unconfirmed with the farmer, build it
   but note it clearly in your phase report as something to verify with him
   — don't silently resolve the open question yourself.

## Conventions to follow (already established in this codebase)

- All money is stored as whole millimes (`INTEGER`); never do arithmetic on
  raw millimes values in a screen — read `utils/currency.ts` and reuse it
  for parsing/formatting, and keep aggregation math in the repository/query
  layer, not components.
- `statut` on `credits` is a stored, derived column (open/partiel/soldé) —
  use it directly for filtering rather than recomputing paid-vs-total in
  the UI.
- Solde is never stored for `transactions`; it's a running sum ordered by
  (date, id) per caisse. Reuse whatever computation already backs the
  Caisses detail screen rather than writing a second implementation.
- Keep a repository/data-access layer between SQLite and UI — screens
  should not contain raw SQL.
- All UI text in French, matching the glossary in `CLAUDE.md` exactly
  (e.g. "Total encaissé", "Créances", "Dettes", not translated equivalents).
- TypeScript strict mode throughout.
- `npm test` and `npm run typecheck` (run from `app/`) must pass before
  declaring any task done — see `app/AGENTS.md`.

## Definition of done

End with a real on-device walkthrough (same device/process as prior
phases — check `TASKS.md` for exactly what those looked like, keeping in
mind the son may not have the phone in hand for every session; if so, say
so explicitly rather than marking the walkthrough done): open each stats
screen against real data already in the app from prior phases' testing,
confirm the numbers match what you'd compute by hand from the underlying
tables, confirm charts render without crashing on an empty caisse/site
(zero data is a real state, not just a loading state), and confirm the
Accueil dashboard's numbers agree with the per-module screens. Confirm
every table that existed before your changes is unchanged afterward except
any of your own test data (then remove that test data). Report back what
was built, the on-device results, the charting library you picked and why,
and any open questions — matching the format used in previous phase
reports in `TASKS.md` (see the Phase 6 entry for the level of detail
expected), and flag the consolidated "Total caisses" figure as still
pending the farmer's confirmation per open question #1.
