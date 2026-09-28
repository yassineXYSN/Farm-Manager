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
2. `ARCHITECTURE.md` — the full data model, screen map, and in particular
   the **"OCR pipeline"** section: it already lays out the capture → ML Kit
   → heuristic field extraction → editable review form flow for the task
   below. Also skim "Resolved decisions" (R1–R11) so you don't re-litigate
   settled product calls, and the two open questions logged at the end of
   "Open questions / assumptions", raised by the Phase 5 walkthrough
   (inexact alarm timing, dev-build-only install) — background only, not
   blocking, not part of this phase's scope.
3. `TASKS.md` — the phased build plan. Phases 0 through 5 are complete and
   checked off (`[x]`): scaffolding, the SQLite data layer, and four full
   modules (Caisses, Ventes, Approvisionnement, Crédits unifiés), each
   verified with a real on-device walkthrough on the user's Samsung
   Galaxy A34. You are starting **Phase 6 — Scan de facture (OCR)**, the
   first unchecked phase.

Also check whatever spec/implementation-plan process this repo already has —
`docs/superpowers/specs/` and `docs/superpowers/plans/` have one spec +
one plan per completed phase (Phase 2, 3, 5). Follow the same pattern here:
write a spec, then an implementation plan, then build. Don't invent a
different process.

## Phase 6 scope, in order

Phase 6 adds invoice scanning to the Approvisionnement add-entry form, using
on-device OCR only (no cloud vision API — zero cost, zero internet
dependency, per the locked decision in `CLAUDE.md`). Build in this order:

1. **Entry point.** Add a "Scanner une facture" action to the
   Approvisionnement add-entry form, offering camera capture
   (`expo-camera`) or picking an existing photo (`expo-image-picker`).
2. **Text recognition.** Integrate `@react-native-ml-kit/text-recognition`
   and confirm it actually returns text on a real device build — this
   needs the custom dev client from Phase 0 and will **not** work in plain
   Expo Go. Expect a dev-client rebuild for this phase (same as the camera
   module in Phase 2 and notifications in Phase 5).
3. **Field extraction.** Build `utils/ocr/extractFields.ts` per
   `ARCHITECTURE.md` → "OCR pipeline": date (dd/mm/yyyy and common variants),
   montant (near "TOTAL"/"MONTANT"/"NET À PAYER" keywords, falling back to
   the largest currency-like number), num bon de livraison (near "BL"/"Bon
   de livraison"/"N°"), fournisseur candidate (first/largest-font text
   block). All heuristic, all just a starting guess.
4. **Review screen.** Photo shown alongside a form pre-filled with the
   guesses, every field editable, nothing saved until explicit confirm —
   this is non-negotiable per `CLAUDE.md`: OCR must never auto-save
   silently. Store the raw OCR text alongside the saved row for future
   re-parsing/tuning.
5. **Real-world tuning.** Test against a handful of real invoice photos —
   ask the user for a few sample phone photos of actual invoices if
   possible — and tune the heuristics against real messiness (skew, glare,
   handwriting, multiple totals on one receipt), not just clean synthetic
   cases.

## Conventions to follow (already established in this codebase)

- All money is stored as whole millimes (`INTEGER`), never decimal dinars —
  there's a shared currency utility (`utils/currency.ts`) for
  parsing/formatting, use it rather than doing math on dinars directly.
- Keep a repository/data-access layer between SQLite and UI — screens should
  not contain raw SQL.
- All UI text in French, matching the glossary in `CLAUDE.md` exactly.
- Any photo attached to an entry follows the existing pattern from
  Approvisionnement/Caisses (stored file URI, removed when its entry is
  deleted).
- TypeScript strict mode throughout.
- `npm test` and `npm run typecheck` (run from `app/`) must pass before
  declaring any task done — see `app/AGENTS.md`.

## Definition of done

End with a real on-device walkthrough (same device/process as prior phases —
check `TASKS.md` for exactly what those looked like): scan a real invoice
photo via camera, scan one via gallery picker, confirm the review form is
pre-filled and photo is visible for comparison, edit a wrong guess and save,
confirm the saved approvisionnement row and its photo/raw-OCR-text are
correct, and run whatever "vérifier la base de données" / built-in DB
self-check screen this app already has. Confirm every table that existed
before your changes is unchanged afterward except the walkthrough's own test
data (then remove that test data). Report back what was built, the
on-device results (including how well the heuristics performed on real
invoices and what, if anything, needed tuning), and any open questions —
matching the format used in previous phase reports in this repo (see the
Phase 5 entry in `TASKS.md` for the level of detail expected).
