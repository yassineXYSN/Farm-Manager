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
2. `ARCHITECTURE.md` — the full data model, screen map, OCR pipeline design,
   backup/export design, and a "Resolved decisions" section (R1–R7) recording
   product decisions the user (the farmer's son, who commissioned this app)
   already made. Pay special attention to **R2**, at the end of that section:
   it already contains the schema design and a tested migration approach for
   the exact task below — do not redesign it, build what's written there.
3. `TASKS.md` — the phased build plan. Phases 0 through 4 are complete and
   checked off (`[x]`): scaffolding, the SQLite data layer, and three full
   modules (Caisses, Ventes, Approvisionnement), each verified with a real
   on-device walkthrough on the user's Samsung Galaxy A34. You are starting
   **Phase 5 — Crédits unifiés**, the first unchecked phase.

Also check whatever spec/implementation-plan process this repo already has —
look for a `docs/` folder (e.g. `docs/superpowers/specs/`) with specs from
earlier phases, and follow the same pattern here: write a spec, then an
implementation plan, then build. Don't invent a different process.

## Phase 5 scope, in order

Phase 5 unifies client credit (from Ventes) and supplier credit (from
Approvisionnement) into one "who owes us / who we owe" view, adds
standalone credits not tied to any sale or purchase, and adds due-date
reminders. Build in this order:

1. **Migration.** Give the migration runner a per-migration "foreign keys
   off" option (`PRAGMA foreign_keys = OFF` before the transaction,
   `PRAGMA foreign_key_check` before commit, `foreign_keys = ON` after).
   Then add a migration that rebuilds the `credits` table with nullable
   `source_type`/`source_id` columns (both null together = a standalone
   credit; both set together = linked to a vente/approvisionnement) plus a
   new `motif` (reason/free text) column. Test this migration explicitly
   against a database that already has credits **with** repayments recorded
   — a naive rebuild is known to fail at COMMIT in that case; your migration
   must handle it (R2 in ARCHITECTURE.md has the details of why and how).
2. **Standalone credits.** Create/edit/delete a credit not linked to any
   sale or purchase — a client or fournisseur owing/being owed money for
   any reason (e.g. a verbal debt). Fields: name (with autocomplete
   suggestions from existing clients/fournisseurs, matching the pattern used
   elsewhere in the app), montant, motif (free text reason), optional due
   date. Repaid the same way as any other credit (partial payments allowed).
3. **List screen.** All open/partial credits, both client-side and
   fournisseur-side, sorted by due date, with overdue ones visually flagged.
4. **Credit detail screen.** Shows the history of partial payments, has an
   "enregistrer un paiement" (record a payment) action, and recomputes the
   credit's `statut` (status) in the same database transaction as the
   payment insert — never let stored status drift out of sync with actual
   payments.
5. **Local notification reminder**, N days before the due date, via
   `expo-notifications` (make the number of days configurable, default e.g.
   3).

## Conventions to follow (already established in this codebase)

- All money is stored as whole millimes (`INTEGER`), never decimal dinars —
  there's a shared currency utility for parsing/formatting, use it rather
  than doing math on dinars directly.
- Keep a repository/data-access layer between SQLite and UI — screens should
  not contain raw SQL.
- All UI text in French, matching the glossary in `CLAUDE.md` exactly.
- Any delete that cascades (removes dependent rows) must show a confirmation
  naming what will be removed, not silently cascade.
- A client or fournisseur left with no remaining sale, purchase or credit
  after a delete is itself removed automatically (this rule already exists
  elsewhere in the app — apply it here too if deleting a standalone credit
  leaves someone orphaned).
- TypeScript strict mode throughout.

## Definition of done

End with a real on-device walkthrough (same device/process as prior phases,
check `TASKS.md` for exactly what those looked like): create a standalone
credit on both the client and fournisseur side, record a partial payment,
record a full repayment, confirm an overdue credit is visually flagged,
confirm the notification actually fires, confirm cascading delete works and
is confirmed first, run whatever "vérifier la base de données" / built-in
DB self-check screen this app already has, and confirm every table that
existed before your changes is unchanged afterward except for the
walkthrough's own test data (then remove that test data). Report back what
was built, the on-device results, and any open questions — matching the
format used in previous phase reports in this repo.
