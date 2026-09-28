You're picking up an existing project called "Gestion Ferme" — a mobile app
(React Native + Expo, TypeScript) replacing a Tunisian farmer's Excel-based
bookkeeping for farm spending, sales and supplier credit. You have no memory
of prior work on this app; everything you need is in this repo. Read these
three files in full, in this order, before doing anything else:

1. `CLAUDE.md` — durable project context: locked technical decisions
   (Expo custom dev client, 100% local SQLite storage, on-device OCR,
   French UI), and a domain glossary of French farm-bookkeeping terms
   (caisse, rubrique, solde, à crédit, etc.) that the UI must use exactly —
   don't translate these to generic English equivalents. Read point 4 under
   "Important product behaviors" closely: backup/export exists precisely
   *because* there is no cloud copy of this data — losing the phone loses
   everything without it. Treat this phase as the safety net for every
   phase before it, not a nice-to-have.
2. `ARCHITECTURE.md` — read **"Backup / export / import"** in full (export
   backup, restore backup, Excel export are already scoped there) and
   **"Data model"** for the full table list you'll be serializing. Also
   read **resolved decision R2** ("No legacy import" — the farmer restarts
   fresh each season, so `reference/` is field-name reference only, never a
   thing to import) and skim the rest of "Resolved decisions" (R1–R15) so
   you don't re-litigate settled product calls.
3. `TASKS.md` — the phased build plan. Phases 0 through 7 are complete and
   checked off (`[x]`): scaffolding, the SQLite data layer, four full
   modules (Caisses, Ventes, Approvisionnement, Crédits unifiés), invoice
   scanning (OCR), and Statistiques. Three items across Phases 6 and 7 are
   intentionally still open — the on-device walkthroughs for both, plus
   real Tunisian invoice tuning — all blocked on the son having physical
   access to the phone again, not a defect; don't try to close them in this
   phase. You are starting **Phase 8 — Backup / export / import**, the
   first unchecked phase.

Also check `docs/superpowers/specs/` and `docs/superpowers/plans/` — one
spec + one plan per completed phase (Phases 2, 3, 5, 6, 7). Follow the same
pattern here: write a spec, then an implementation plan, then build. Don't
invent a different process.

## Phase 8 scope, in order

1. **Export backup.** Serialize every table in "Data model" to one JSON
   file (`ferme-backup-YYYY-MM-DD.json`), write it to
   `FileSystem.documentDirectory`, then open the share sheet
   (`expo-sharing`) so the farmer can save it to Drive/WhatsApp/email/SD
   card. Include a schema/app version marker in the file so a future
   restore can tell an old backup apart from a new one.
2. **Restore backup.** Pick a previously exported JSON file and load it
   into the local SQLite DB. `ARCHITECTURE.md` calls for a clear choice
   between wipe (replace everything) and merge — design what "merge" even
   means here (e.g. colliding ids, duplicate caisses/rubriques/clients by
   name) before writing code, and put that reasoning in the spec; if a safe
   merge isn't well-defined, it's fine to ship wipe-and-replace only for
   this phase and log the merge case as an open question rather than
   guessing at risky behavior with the farmer's only copy of his data.
   This restore flow is also the phone-to-phone/Android-to-iPhone
   migration path, so it needs to work standalone, without the app that
   produced the backup still installed.
3. **Excel export.** One workbook per caisse, reproducing the familiar
   Date / Désignation / Rubrique / Entrée / Dépenses / Solde layout from
   `reference/caisse 2025 - 2026.xlsx` (see "Reference workbooks" in
   `ARCHITECTURE.md` for the exact original shape) — close enough that the
   farmer or his accountant recognizes it immediately. Solde is a running
   balance here too; decide whether to write it as a live formula (like the
   original) or a computed value, and record that choice.
4. **Paramètres wiring.** Surface all three actions (export backup, restore
   backup, Excel export) from the Paramètres screen, per the navigation map
   in `ARCHITECTURE.md`.

No legacy importer: decision R2 is final, don't build one for the files in
`reference/`.

## Conventions to follow (already established in this codebase)

- All money is stored as whole millimes (`INTEGER`); never do arithmetic on
  raw millimes values outside `utils/currency.ts` — reuse it for both the
  JSON export/import and the Excel export's number formatting.
- Keep a repository/data-access layer between SQLite and UI — screens
  should not contain raw SQL, including the backup/restore code.
- A destructive action (wipe-and-restore in particular) needs a clear,
  explicit confirmation step before it runs — this app has no cloud copy to
  fall back on if a restore goes wrong.
- All UI text in French, matching the glossary in `CLAUDE.md` exactly.
- TypeScript strict mode throughout.
- `npm test` and `npm run typecheck` (run from `app/`) must pass before
  declaring any task done — see `app/AGENTS.md`.

## Definition of done

End with a real on-device walkthrough (same device/process as prior
phases — check `TASKS.md` for exactly what those looked like, keeping in
mind the son may not have the phone in hand for every session; if so, say
so explicitly rather than marking the walkthrough done, the way Phases 6
and 7 did): export a backup and confirm the JSON file is complete and
correct against the live database, restore it (both into the same
database and, if feasible, a freshly reset one, to test the standalone
migration path), confirm every table matches what was exported, generate
an Excel export and open it to confirm the layout and running Solde are
right, and run "Vérifier la base de données" before and after to confirm
nothing else moved. Report back what was built, the on-device results, how
you resolved the wipe-vs-merge restore question and why, and any open
questions — matching the format used in previous phase reports in
`TASKS.md` (see the Phase 7 entry for the level of detail expected).
