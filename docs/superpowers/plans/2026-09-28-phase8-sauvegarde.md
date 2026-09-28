# Phase 8 — Sauvegarde, restauration, export Excel Implementation Plan

> Steps use checkbox (`- [x]`) syntax for tracking. Built from the Phase 8
> brief in a cloud session (no phone attached); decisions are in the spec.

**Goal:** A full JSON backup of every table, shared off the phone; a restore that replaces the phone's data with a backup (same phone or a new one) only after a check, a preview, an explicit confirmation and an automatic copy; an Excel export of the caisses in the layout of `caisse 2025 - 2026.xlsx` with a live, pre-computed Solde — all three from Paramètres.

**Architecture:** One repository, `src/db/backup.ts` (TDD, real SQLite), holds every SQL statement of the backup and the restore: generic over the schema's tables, foreign-key order read from the schema, a scratch database built by the app's own migrations to check (and upgrade) a file before anything is replaced, one transaction with a read-back comparison to replace. A pure SpreadsheetML writer (`src/utils/xlsx.ts`, fflate for the zip) and a pure caisse-sheet layout (`features/sauvegarde/excelCaisses.ts`) fed by the existing repositories. File, picker and share code in `features/sauvegarde/`, each native module behind one file. No schema change.

**Tech Stack:** Expo SDK 57, RN 0.86, TypeScript strict, React Query 5, expo-sqlite, expo-file-system (new File API), expo-document-picker (Phase 6); **new:** `fflate` 0.8.3 (JS), **`expo-sharing` ~57.0.22 (native) → one dev-client rebuild, shared with Phases 6–7's.**

**Spec:** `docs/superpowers/specs/2026-09-28-phase8-sauvegarde-design.md`

## Global Constraints

- UI text in French: Sauvegarde, Exporter une sauvegarde, Restaurer une sauvegarde, Dernière sauvegarde, Remplacer mes données par cette sauvegarde, Rien n'a été modifié, Sauvegardes sur ce téléphone, Choisir un fichier…, Envoyer, Export Excel, Exporter en Excel, Toutes les caisses, Photo absente de ce téléphone; glossary words unchanged (Caisse, Opérations, Rubrique, Entrée, Dépenses, Solde…).
- Money: whole millimes in the file, untouched; any JS sum through `sommeMillimes`, any cell value through `millimesEnDecimal` (`utils/currency.ts`). Totals from SQL, soldes from `listTransactions`.
- Screens and file code never write SQL: everything in `db/backup.ts` (and `db/stats.ts` for the répartition).
- Nothing replaces his data without: a checked file, a preview, the red button, the dialog, the automatic copy, one transaction with a read-back comparison. Any failure → rollback, "Rien n'a été modifié".
- `diagnostic_ping` is never backed up nor touched by a restore.
- `npm test` + `npm run typecheck` (from `app/`) before every commit; commits end with the Co-Authored-By and Claude-Session lines.

## Review Focus

1. **A restore that fails half-way** → nothing changed. Test: an injected failure inside `remplacerDonnees` leaves every table as before.
2. **A backup that is not quite right** (hand-edited, truncated, from a newer app) → refused before the preview, target untouched. Test: each refusal case.
3. **Restoring into a fresh install** → every table and counter equal to the source, rubriques included (a deleted default stays deleted). Test: round trip into a new migrated database.
4. **The Excel Solde** → cached value = the app's solde, and the formula recalculated by a spreadsheet gives the same. Test: Jest cell checks + LibreOffice recalculation.
5. **A rubrique name with `*`, `?`, `~` or `"`, or two names differing only by an accented capital ("Électricité" / "électricité")** → its formula counts only it. Test: quoting + LibreOffice recalculation.
6. **A build without expo-sharing** → only sharing fails, naming the file's place (lazy `require` in `partage.ts`). The phone's current (pre-Phase 6) dev client cannot start the app at all — Phase 6's native modules load at start — so the rebuild comes first (Task 7).

## File map

| File | Responsibility |
|---|---|
| `app/package.json` | `fflate`, `expo-sharing` |
| `src/utils/currency.ts`, `src/utils/dates.ts` | `millimesEnDecimal`, `sommeMillimes`, `serieExcel` |
| `src/db/backup.ts` + `__tests__/backup.test.ts` | export, check, replace |
| `src/db/stats.ts` | `getDepensesParRubrique` (shared with `getCaisseStats`) |
| `src/utils/xlsx.ts` + `__tests__/xlsx.test.ts` | workbook writer |
| `src/features/sauvegarde/excelCaisses.ts` + test | caisse sheet layout, workbook of caisses |
| `src/features/sauvegarde/{fichiers,stockage,partage,queries}.ts` | names, folder, picker, sharing, hooks |
| `src/features/sauvegarde/{SauvegardeCard,ExcelCard,RestaurationScreen}.tsx` + tests | screens |
| `src/features/settings/ParametresScreen.tsx`, `src/navigation/*` | cards, `Restauration` route |
| `src/components/PhotoField.tsx`, `src/utils/photos.ts` | "Photo absente de ce téléphone" |
| `src/db/selfTest.ts`, `src/features/sauvegarde/selfCheck.ts`, `features/settings/useDatabaseCheck.ts` | checks 11 and 12 |
| `scripts/export_check/` | LibreOffice recalculation, Hermes comparison |
| `ARCHITECTURE.md`, `TASKS.md` | decisions, open questions 16–18, Phase 8 ticks |

---

### Task 1: Dependencies and helpers
- [x] `npm i --save-exact fflate@0.8.3`; `EXPO_OFFLINE=1 npx expo install expo-sharing` (SDK 57's `bundledNativeModules.json`: ~57.0.22).
- [x] Tests then code: `millimesEnDecimal` (0, negatives, 3 decimals trimmed, large), `sommeMillimes` (refuses decimals / unsafe), `serieExcel` (1900 leap-year quirk irrelevant after 1900-03-01; 2025-10-06 → 45936). Commit — "Add the helpers the backup and the Excel export need".

### Task 2: Backup repository (TDD)
- [x] `creerSauvegarde` / `sauvegardeEnJson` / `lireJsonSauvegarde` / `verifierSauvegarde` / `remplacerDonnees` / `compterDonnees` per the spec, tests first on the test farm: table list, columns, order, counters, control, versions; round trips (same database, fresh database, counters continue); every refusal case leaves the target identical; v3 backup upgraded; injected failure rolls back.
- [x] Commit — "Back up every table and restore it after checking it on a scratch database".

### Task 3: Excel export
- [x] `utils/xlsx.ts` (TDD, unzipped with fflate): parts, shared strings, style dedupe, escaping, column letters, sheet names.
- [x] `getDepensesParRubrique` in `db/stats.ts` (`getCaisseStats` uses it; its tests unchanged).
- [x] `excelCaisses.ts` (TDD): the test farm's sheets cell by cell, empty caisse, entrées only, memo line, criteria escaping, all-caisses workbook.
- [x] `scripts/export_check/recalc_check.sh` (LibreOffice recalculation = cached values) and `hermes_check.sh` (Hermes bytes = Node's); run both; render a sheet to an image and compare with the reference by eye.
- [x] Commit — "Export the caisses to Excel in the layout of his workbook".

### Task 4: Files, sharing and screens
- [x] `fichiers.ts` (pure, tested), `stockage.ts`, `partage.ts`, `queries.ts`.
- [x] Paramètres: Sauvegarde and Export Excel cards; `Restauration` stack screen; PhotoField missing-file tile.
- [x] Screen tests (real SQLite, file system / picker / sharing faked): export writes and shares; Excel choice; restore preview, cancel = nothing changed, confirm = copy written then restored then Accueil; bad file = reason, nothing changed.
- [x] Commit — "Export, restore and share from Paramètres".

### Task 5: Self-check and bundle
- [x] `checkSauvegarde` (db/selfTest.ts) + `checkExportExcel` (features/sauvegarde/selfCheck.ts) → 12 checks; `useDatabaseCheck` test updated.
- [x] `npx expo export --platform android` (Hermes bytecode). Commit — "Check the backup and the Excel export on the phone".

### Task 6: Docs
- [x] ARCHITECTURE (tech stack, backup section as built, open questions 16–18), TASKS (Phase 8 ticks, walkthrough pending). Commit — "Record the Phase 8 decisions and the walkthrough still to do".

### Task 7: Walkthrough on the Galaxy A34 (from the son's computer — this session had no USB device)

Native change → rebuild (also brings Phases 6–7's modules). Rules as in Phases 2–7: snapshot first, test data named "Test …", everything removed afterwards, every table compared. **Never clear the farmer's phone to test the fresh-install path: use an emulator.**

- [ ] **Setup:** check out the branch, `cd app && npm ci`; force-stop the app; snapshot the database *and the photos* (`adb exec-out run-as com.gestionferme.app cat files/SQLite/gestion-ferme.db > before.db`, same for `-wal` / `-shm`; `adb exec-out run-as com.gestionferme.app tar c files/photos > photos-before.tar`); `npx expo run:android --device SM_A346E` (installs in place, data kept); Metro, `adb reverse tcp:8081 tcp:8081`.
- [ ] **Step 1 — before:** Paramètres → "Vérifier la base de données": 12/12, schema v5, note the ping count. The Sauvegarde card says "Aucune sauvegarde pour l'instant".
- [ ] **Step 2 — export:** "Exporter une sauvegarde" → the share sheet opens → save it to Drive (or send it to the son on WhatsApp) — this is the real off-phone copy; also `adb exec-out run-as com.gestionferme.app cat files/sauvegardes/ferme-backup-YYYY-MM-DD.json > backup.json`. The card now shows today's date.
- [ ] **Step 3 — the file against the database:** on the computer, for each of the 11 tables, `sqlite3 before.db "SELECT COUNT(*) FROM <t>"` and the `_millimes` sums = `controle` in `backup.json`; `SELECT * FROM caisses` / `rubriques` / `parametres` = their arrays; `diagnostic_ping` absent; `versionSchema` 5.
- [ ] **Step 4 — restore into the same database:** Restaurer une sauvegarde → the exported file under "Sauvegardes sur ce téléphone" → preview: both columns equal → red button → dialog → Remplacer → "Sauvegarde restaurée", back on the Accueil with the same numbers; a `ferme-avant-restauration-…json` appears in the list. Pull the database: every table equal to `before.db` (only `diagnostic_ping` differs).
- [ ] **Step 5 — cancel and refusals:** open the preview again, "Annuler" in the dialog → nothing changed; "Choisir un fichier…" → pick a photo or a PDF → "n'est pas une sauvegarde", "Rien n'a été modifié".
- [ ] **Step 6 — fresh install (emulator):** `adb -e install` the same dev build on an Android emulator (or a spare phone), open it (empty app, 30 seeded rubriques), push `backup.json` to its Downloads (`adb -e push backup.json /sdcard/Download/`), Restaurer → Choisir un fichier… → preview (phone side: 0 opérations, 30 rubriques) → Remplacer. Pull its database: every table and `sqlite_sequence` equal to `before.db`. Open an entry with a photo: "Photo absente de ce téléphone". Add one opération: its id follows the backup's counter.
- [ ] **Step 7 — Excel:** on the A34, "Exporter en Excel" → "Toutes les caisses" → share to Drive / the son; also one caisse alone. Open on a computer (Excel or LibreOffice) and in the phone's viewer: header row 7 B–I, grey, dates, amounts `#,##0.000`; each Solde cell a formula `=F…-G…+H…` whose value = the caisse screen's solde on that row; Total = the caisse card; Répartition = the Statistiques breakdown. Change one Dépenses cell on the computer: the Solde below and the Total follow.
- [ ] **Step 8 — after:** "Vérifier la base de données" 12/12; pull the database and compare every table with `before.db` (only `diagnostic_ping` grows); photos folder unchanged (`tar` listing equal). Delete the test files if any.
- [ ] **Step 9 — record:** TASKS.md Phase 8 on-device item ticked with what was compared; open questions 16–18 asked to the son. Commit — "Complete Phase 8: backup, restore and Excel verified on the Galaxy A34".
