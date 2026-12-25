# Gestion Ferme — Project Instructions

## What this is

A mobile app (Android first on a Samsung phone, built so an iOS build later needs
minimal changes) to replace a farmer's Excel-based bookkeeping. The farmer (the
end user) currently tracks everything in loose Excel workbooks. His son
(the person commissioning this app) is not a developer — he is briefing a
coding agent (you) to build this from scratch.

Two real Excel workbooks sit in `reference/` on his computer, not in git (`caisse 2025 - 2026.xlsx` and
`vente vigne 2026.xlsx`). **Read them before building the data layer** — they
are the ground truth for what fields matter and how this farm actually works.
Use `openpyxl` (Python) or a Node xlsx reader to inspect them; don't guess.

Full requirements and rationale live in `ARCHITECTURE.md`. Build order lives in
`TASKS.md`. This file is the durable context and constraints — read it first,
every session.

## Locked decisions (do not revisit without asking the user)

- **Framework:** React Native + Expo, TypeScript. Use an Expo custom dev client
  (via `expo prebuild` / EAS Build) rather than plain Expo Go, because on-device
  OCR requires a native module Expo Go doesn't include.
- **Storage:** 100% local on the phone. `expo-sqlite` only. **No backend, no
  accounts, no cloud sync.** The user explicitly chose this to keep it free and
  simple. Multi-device support is solved via manual export/import (see below),
  not live sync.
- **OCR:** On-device only (e.g. `@react-native-ml-kit/text-recognition`), so it
  works with zero internet and zero per-scan cost. This was a deliberate
  trade-off over cloud AI vision extraction — accuracy will be imperfect
  (especially on messy or handwritten invoices), so **every scan must land on
  an editable, pre-filled form, never auto-save silently.** Treat manual
  correction as core UX, not a fallback path.
- **UI language:** French, matching the farmer's existing vocabulary exactly
  (see glossary below). Don't translate domain terms to English in the UI.
  Code (variables, table names, comments) can stay in English/French mixed as
  is natural — doesn't need to match UI strings.
- **Platform now:** Android (Samsung). Write everything platform-agnostically
  (avoid Android-only APIs) so an iOS build later is close to a recompile, not
  a rewrite.

## Domain glossary (French farm bookkeeping terms)

| Term | Meaning |
|---|---|
| Caisse | A cash ledger/account for one activity or project (e.g. "Céréales", "Vignes"). Each has its own running balance. |
| Désignation | Free-text description of a transaction line |
| Rubrique | Category of a transaction (e.g. "mazout" = diesel, "manœuvre" = day labor, "location" = rental, "réparation et entretien" = repair & maintenance) |
| Entrée | Money in (income) |
| Dépense | Money out (expense) |
| Solde | Running balance (cumulative entrées − dépenses) |
| Vente du jour | That day's sales total (used in the vineyard/grape sales sheets) |
| Bon de livraison (BL) | Delivery note/slip that accompanies a supplier delivery — has a number, used to match against invoices |
| Approvisionnement | Procurement/supply — buying farm inputs (seed, fuel, parts, materials, etc.) |
| À crédit | Bought/sold on credit — payment due later, not at time of transaction. **This is central to the whole app** — both suppliers extending credit to the farm, and the farm extending credit to buyers (e.g. grape buyers who pay partially and owe the rest). |
| Fournisseur | Supplier (who the farm buys from) |
| Client / Personne | Buyer/customer (who buys from the farm, e.g. grapes) |

## Data model source of truth

See `ARCHITECTURE.md` → "Data model" for the full schema. Summary of the
modules and how they map to the old Excel sheets:

- **Caisses** (generic cash ledgers) ← replaces `céréales`, `Vignes`, `SGR`,
  `Caisse` sheets in `caisse 2025 - 2026.xlsx`. One reusable module, N
  instances (the user creates a caisse per project/activity, not hardcoded).
- **Ventes** (sales + customer credit) ← replaces `Mehrine`, `Borj Touta`
  sheets in `vente vigne 2026.xlsx`. One reusable module, N sites.
- **Approvisionnement** (procurement) ← brand new, requested directly by the
  user: two ledgers, "de notre société" (internal) and "hors société"
  (external), same schema, distinguished by a `source` field. Fields
  explicitly requested: what was bought, `valeur` (value), `num bon de
  livraison`. Add supplier + payment/credit terms on top (see below) since
  they said suppliers extend credit.
- **Crédits** (unified receivables/payables) ← new, ties together customer
  credit from Ventes and supplier credit from Approvisionnement into one
  "who owes / who we owe" view with due dates and partial payments.
- **Statistiques** — derived views/aggregates over the above, no separate
  source data.
- **Stock** (inventory, added 2026-10-16, R23) ← `reference/stock_organise.xlsx`:
  produits, the sites that hold them, and entrée/sortie movements. The stock
  is always the sum of the movements, never a stored number.
- **Employés** (personnel, added 2026-10-16, R24): employees with a day rate,
  daily pointage (absent / demi-journée / journée), and salary payments and
  avances; what an employee is owed is earned minus paid. A payment can be
  paid from a caisse: it is then also a dépense there (R25), like a purchase.

## Important product behaviors

1. **Never lose data to a bad OCR read.** Scanning always opens a review
   screen with the extracted fields editable, plus the source photo visible
   for comparison, before anything is saved.
2. **Rubriques (categories) must be user-extensible**, not a hardcoded enum —
   the old sheets show ad hoc categories the farmer invented over time.
   Ship with the categories seen in the reference files as sensible defaults.
3. **Credit is a first-class concept, not an edge case.** Any sale or
   procurement entry can be partially or fully "à crédit", needs a
   counterparty name, and should support recording partial repayments over
   time until settled. Favor a due-date + local notification reminder — the
   user described this as a recurring pain point.
4. **Backup/export must exist before this ships**, since there is no cloud
   copy of the data — losing the phone means losing everything otherwise.
   Build a "export full backup" (JSON) and "restore from backup" flow early,
   not as a last-minute add-on. Also offer an Excel export so the farmer can
   still share a spreadsheet with others (e.g. an accountant) if needed.
5. **Legacy import: yes, of his caisse sheets** (reversed 2026-09-29 at the
   son's request, `ARCHITECTURE.md` → "Resolved decisions" R19). Paramètres
   → "Importer depuis Excel" reads a workbook laid out like
   `reference/caisse 2025 - 2026.xlsx` into caisses, previewed and checked
   against the solde Excel shows before anything is written. His stock
   workbook's Mouvements sheet is imported from Stock → Excel (R23). The
   ventes workbook is not imported (yet).
6. **Updates never lose his data.** A new APK is installed over the old one:
   same package, same signing key (`app/android/app/debug.keystore`, the
   React Native template's), a higher `versionCode`. Migrations only ever
   add (never edit a shipped one), and the app writes a full backup before
   a migration runs on his database (R22).

## Working conventions

- Git: `main` is what shipped (tagged `vX.Y.Z`), `dev` is where finished work
  meets, each feature lives on `feature/<topic>` and is merged into `dev` with
  a merge commit once `npm run typecheck` and `npm test` pass. Never commit an
  APK or `dist/` (GitHub rejects files over 100 MB). See `docs/WORKFLOW.md`.

- TypeScript everywhere, strict mode.
- Keep a clean repository/data-access layer between SQLite and UI — screens
  should not write raw SQL.
- Commit working increments; don't let the app sit in a broken state between
  phases in `TASKS.md`.
- Test on a real Android device or emulator via the Expo custom dev client
  after every phase that touches native code (camera/OCR especially — Expo
  Go will NOT run those features and will fail confusingly if used).
- When in doubt about a business rule the two reference Excel files don't
  make obvious (e.g. exactly what distinguishes "de notre société" vs "hors
  société" procurement), make a reasonable assumption, document it in
  `ARCHITECTURE.md` under "Open questions", and keep going rather than
  blocking — the user can correct it later since it's just a label/filter,
  not a structural risk.
