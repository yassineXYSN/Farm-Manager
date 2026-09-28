# Phase 8 — Sauvegarde, restauration, export Excel: design

Written 2026-09-28 from the Phase 8 brief (`PHASE8_PROMPT.md`), which set the
scope, the build order and three questions to settle here: what a restore
"merge" would mean, whether the Excel Solde is a live formula or a value, and
how a backup tells its version. Not yet reviewed by the son. No schema change:
every decision below is a file format, a screen or a label, and the one that
touches his data (restore) only ever replaces it after an explicit
confirmation and an automatic copy of what it replaces. Source requirements:
`CLAUDE.md` → "Important product behaviors" 4 and 5, `ARCHITECTURE.md` →
"Backup / export / import", "Data model", "Reference workbooks", R2.

## Goal

Everything the farmer has typed lives only in one SQLite file on one phone.
Phase 8 is the safety net for Phases 1–7: a backup he can send off the phone
in two taps, a restore that puts it back — on the same phone after a mistake,
or on a new phone (Android or a future iPhone) after a loss — and a
spreadsheet of his caisses that he or an accountant recognizes as his own.

Success = on the Galaxy A34: a backup whose every table matches the live
database; restored into the same database (nothing moves) and into a freshly
installed app (everything comes back); an Excel export that opens with the
layout of `caisse 2025 - 2026.xlsx` and the right running Solde; "Vérifier la
base de données" green before and after, and nothing else changed.

## Decisions

| Topic | Decision |
|---|---|
| Backup file | **`ferme-backup-YYYY-MM-DD.json`** (the phone's date), UTF-8 JSON, written to `documentDirectory/sauvegardes/`, then the share sheet opens (`expo-sharing`) so he sends it to Drive, WhatsApp, e-mail… A second export the same day replaces that day's file (the latest state is the one worth keeping). |
| What it holds | **Every table of the schema** except `diagnostic_ping` (the database check's own log) and SQLite's internal tables — today the 11 tables of "Data model" — with every column and every row, in rowid order; the **AUTOINCREMENT counters** (`sqlite_sequence`), so an id deleted before is never handed out again after a restore; and a **contrôle**: per table, its number of rows and the sum of each `_millimes` column. All read in one transaction (one consistent snapshot). The table list is read from the schema, so a table added by a later migration is backed up with no code change; a test pins today's list to the 11 tables. |
| Version marker | `format: "gestion-ferme-sauvegarde"` (what the file is), **`versionFormat: 1`** (the file's own layout), **`versionSchema: 5`** (`PRAGMA user_version`: the shape of the tables inside), `versionApplication` (app.json), `plateforme` (android / ios), `exporteLe` (ISO time). |
| Money | Amounts stay **whole millimes** in the file, exactly as stored — no conversion either way. The control sums add millimes with `sommeMillimes` (`utils/currency.ts`), which refuses anything but safe integers; the schema's `typeof(...) = 'integer'` CHECKs refuse a decimal amount on the way back in. |
| Photos | **Not in the file.** They are files, not table rows, and they are big (a camera photo is ~1–2 Mo, a PDF up to 15 Mo): a season's photos would make the backup too large for WhatsApp or e-mail and too large to read back in one piece on the phone — the restore must never be the thing that fails. Each entry keeps its `photo_uri`: restored on the same phone the photos are still there; on another phone the photo field says **"Photo absente de ce téléphone"** instead of a blank tile. The text read on an invoice (`ocr_raw_text`) is a column, so it is in the backup. Asked as open question 16 (a separate photo archive). |
| Restore: wipe or merge | **Wipe-and-replace only** in this phase. "Merge" is not safely definable on this schema (next section); asked as open question 17. The screens say "remplacer", never "fusionner". |
| Restore: safety | 1. The whole file is **checked before anything is shown**: JSON, marker, versions, the control against the rows, then loaded into a **scratch in-memory database** built by the app's own migrations, where every CHECK, UNIQUE and foreign key applies, and read back value for value. 2. A **preview**: what the backup holds against what is on the phone now, table by table. 3. **Two confirmations**: the screen's red "Remplacer mes données" button, then a dialog naming what will be lost. 4. An **automatic copy** of the phone's current data, `ferme-avant-restauration-YYYY-MM-DD-HHhMM.json`, is written before anything is replaced — the undo. 5. **One transaction**: delete, insert, restore the counters, read every table back and compare it with the checked copy; any difference or error rolls back and says "Rien n'a été modifié". |
| Old and new backups | A backup from a **newer** app (`versionSchema` above the app's, or `versionFormat` above 1) is refused: "Mettez l'application à jour". An **older** one is loaded into a scratch database at its own schema version, then **the app's own migrations** bring it up to date — the same code that upgraded the phone — so no separate "backup upgrader" is ever needed. Only v5 backups exist today. |
| Standalone migration path | The restore needs nothing but the file: on a fresh install (a new phone, an iPhone) the seeded rubriques are replaced by the backup's, so a default he had deleted stays deleted. Works without the phone or app that made it. |
| Backups kept on the phone | The restore screen lists the backups kept in `sauvegardes/` (exports and pre-restore copies, newest first); each can be restored or **sent again** (an export he forgot to send). "Choisir un fichier…" opens the phone's file picker (Drive, Téléchargements, WhatsApp…). The app keeps the **10 latest exports and 5 latest pre-restore copies**; older ones are deleted when a new one is written. A copy on the phone does not survive the phone: every screen says to send it elsewhere. |
| Excel: what | **The caisses** (the brief and `ARCHITECTURE.md`: the Date / Désignation / Rubrique / Entrée / Dépenses / Solde layout). He chooses **"Toutes les caisses"** — one workbook, one sheet per caisse, like `caisse 2025 - 2026.xlsx` — or **one caisse**, in a workbook of its own (the brief's "one workbook per caisse"). File: `caisses-YYYY-MM-DD.xlsx` / `caisse-<nom>-YYYY-MM-DD.xlsx`, written in the cache and shared. Ventes, achats and crédits are not exported (out of scope). |
| Excel: layout | His sheets (`Caisse` for the columns): title in B3 ("CAISSE VIGNE — DÉPENSES ET RECETTES"), the period in E5 where his season line was ("Du 06/10/2025 au 27/09/2026 · exporté le 28/09/2026"), the caisse's description in C6 where his remark was; header in row 7, columns **B–I: Date, Désignation, Rubrique, Apporteur, Entrée, Dépenses, Solde, Note** — his `Caisse` sheet keeps who put the money in in column E and the origin in column I. Times New Roman; header 14 bold, centred, grey (`#D9D9D9`, his theme white −15 %), medium outline; rows 12, thin borders, medium left and right edges; dates `dd/mm/yyyy`, centred, on every row (his blank "same day" dates are not reproduced); amounts `#,##0.000`, blank when zero; Solde bold. Then a **Total** row (Σ Entrée, Σ Dépenses, Entrée − Dépenses) and, three rows below, his **"Répartition des dépenses"** table (C–D): each rubrique of the caisse's dépenses, largest first (the Statistiques order), "Sans rubrique" when any, and "Total". His column widths. Printed on A4, one page wide, header row repeated. |
| Excel: Solde | **A live formula with the computed value stored as its result.** Row 8 `=F8-G8`, then `=F9-G9+H8`… exactly his chain, and each formula carries the app's own running solde (`listTransactions`) as its cached value. Excel recalculates on opening (`fullCalcOnLoad`) and stays live when the accountant corrects a row; a viewer that does not calculate (WhatsApp or Drive preview, LibreOffice by default) shows the cached value, which is the app's number. The Total row (`SUM`) and the Répartition work the same way. The Répartition uses **`SUMPRODUCT(EXACT(Rubrique;"nom")*Dépenses)`**, not his `SUMIFS`: SQLite's NOCASE only folds ASCII, so "Électricité" and "électricité" can both exist, and `SUMIFS` (blind to case and accents) would count each in both rows; it would also read `*`, `?` and `~` in a name as wildcards. Sans rubrique: `SUMPRODUCT((Rubrique="")*Dépenses)`. Checked by recalculating the export in LibreOffice with the cached values removed and comparing — and the same check run with `SUMIFS` put in shows both faults (the two électricité rows at 200,250 each, a `Ma*out` rubrique at 0). |
| Excel: writer | **A small SpreadsheetML writer** (`utils/xlsx.ts`: shared strings, styles, formulas with cached values, widths, print setup) zipped with **`fflate` 0.8.3** (MIT, no dependency, plain JavaScript on typed arrays — runs under Hermes, checked). Rejected: SheetJS (`xlsx` 0.18.5 on npm, unmaintained there, cannot write styles — no grey header, no borders — and carries known advisories) and `exceljs` 4.4 (needs Node's streams, Buffer, archiver: polyfills for React Native). No native module. |
| Native | **`expo-sharing` ~57.0.22** (SDK 57's) is native → **one dev-client rebuild — the same one Phases 6 and 7 are waiting for.** It is loaded only when a file is shared; a build without it says so on that action and names the file on the phone. Note: the phone's current dev client (before Phase 6) cannot start the app at all since Phase 6 — Expo's Metro config has `inlineRequires` off, so Phase 6's native modules (document picker, scanner, ML Kit) are loaded at start and throw when missing. The rebuild comes before anything else. `expo-document-picker` is already in (Phase 6). |
| Where | Paramètres, per the navigation map: a **Sauvegarde** card ("Dernière sauvegarde : le 28/09/2026" or "Aucune sauvegarde pour l'instant", **Exporter une sauvegarde**, **Restaurer une sauvegarde**) and an **Export Excel** card (**Exporter en Excel**). The restore has its own screen, **Restaurer une sauvegarde**. |
| After a restore | Every query is refreshed, the app goes back to the Accueil (no screen left showing a record that no longer exists), and the reminders follow the restored credits through the existing sync. |
| Words | "Sauvegarde", "Restaurer", "Remplacer" — plain French, as the brief writes them. Glossary words unchanged: Caisse, Opérations, Rubrique, Entrée, Dépenses, Solde, Ventes, Approvisionnements, Crédits. |
| Schema | None. No migration. |

## Why no merge

A merge adds a backup's rows to the phone's instead of replacing them. It
needs to know, for each row in the file, whether the phone already has it:

- **Rows have no identity shared between two databases.** Ids are each
  phone's own counters: caisse 3 on one phone and caisse 3 on another are
  unrelated, and no row carries a UUID.
- **The lookup tables could be matched by name** — caisses, sites, clients,
  fournisseurs are unique by name, rubriques by name within their scope.
- **The entries cannot.** Two genuine "Manœuvre, 50 DT" dépenses on the same
  day are ordinary (his sheets are full of them). Matching entries by content
  would drop one of them; not matching would duplicate every entry already on
  the phone when he restores the phone's own older backup — the most likely
  reason to press "restore". Either way **the Solde would be silently wrong**,
  and the Solde is the number the app exists for.
- **Credits add a second layer**: `montant_paye` and `statut` are derived from
  the payments; merging a payment list into a credit "with the same person"
  needs rules for a credit edited on both phones.

A safe merge needs a stable id on every row (a UUID column on every table: a
migration) and a rule for a row changed on both sides. That is a structural
choice for the son, not a guess to make with the farmer's only copy of his
data — asked as open question 17, with the two use cases it would serve (two
phones entering in parallel; bringing another phone's caisse over). Until
then, "restore" replaces, and says so.

## File format

```json
{
  "format": "gestion-ferme-sauvegarde",
  "versionFormat": 1,
  "versionSchema": 5,
  "versionApplication": "1.0.0",
  "plateforme": "android",
  "exporteLe": "2026-09-28T15:02:11.000Z",
  "controle": {
    "transactions": { "lignes": 412, "montants": { "entree_millimes": 100000000, "depense_millimes": 34845000 } },
    "…": {}
  },
  "sequences": { "caisses": 3, "transactions": 418, "…": 0 },
  "tables": {
    "caisses": [
      {"id":1,"nom":"Vigne","description":null,"created_at":"2026-09-27T10:12:00.000Z"}
    ],
    "…": []
  }
}
```

Rows are objects keyed by the database's own column names (readable, and
independent of column order); one row per line, so the file stays readable in
a text editor. Values are strings, numbers or null — the only types the
schema stores.

## Data layer — `src/db/backup.ts` (TDD, real SQLite)

All SQL of the backup and the restore lives here; screens and file code call
these functions.

- `creerSauvegarde(db, { versionApplication, plateforme, maintenant })` →
  `Sauvegarde` (the object above), read in one transaction.
- `sauvegardeEnJson(sauvegarde)` → the text, one row per line.
- `lireJsonSauvegarde(texte)` → `Sauvegarde`, or a `DomainError` in French:
  not JSON, not a backup of this app, a newer format, a newer schema, a table
  that is not a list of rows, a value that is not text / number / null, a
  control that does not match the rows.
- `verifierSauvegarde(sauvegarde, ouvrirBaseVide)` → `SauvegardeVerifiee`
  `{ infos, tables, sequences, compte }` (rows at the app's current schema):
  on a scratch database from `ouvrirBaseVide()` — migrated to the backup's
  version, emptied (the seed rubriques), the backup's tables and columns
  compared with that version's (none missing, none extra), rows inserted in
  foreign-key order (read from the schema), the counters set, every row read
  back and compared value for value, then migrated to the current version and
  read out. Always closes the scratch database.
- `remplacerDonnees(db, verifiee)` — one transaction: delete every backed-up
  table (reverse foreign-key order), insert (foreign-key order, several rows
  per statement), replace the counters, read everything back and compare with
  `verifiee`; throws (and rolls back) on any difference. Foreign keys stay on
  throughout. `diagnostic_ping` is never touched.
- `compterDonnees(db)` → rows per table, for the preview.

`ouvrirBaseVide` is passed in: `openDatabaseAsync(':memory:', {
useNewConnection: true })` on the phone (as the database check does),
better-sqlite3 in Jest.

## Excel — `src/utils/xlsx.ts` (pure) and `src/features/sauvegarde/excelCaisses.ts`

- `utils/xlsx.ts`: `ecrireClasseur(feuilles)` → `Uint8Array` (an `.xlsx`).
  A sheet is its name, column widths, rows of cells and print settings; a
  cell is text, a number (a decimal string, never a float computed in JS), a
  date (Excel serial), or a formula with its cached result, plus a style
  (font size, bold, fill, borders, number format, alignment) the writer
  deduplicates into `styles.xml`. Text is XML-escaped and stripped of the
  characters XML forbids. `nomsFeuilles(noms)` makes Excel-legal sheet names
  (≤ 31 characters, no `\ / ? * [ ] :`, unique, never blank).
- `utils/currency.ts`: `millimesEnDecimal(1200500)` → `"1200.5"` (the cell's
  value, exact) and `sommeMillimes`; `utils/dates.ts`: `serieExcel('2025-10-06')`
  → 45936.
- `excelCaisses.ts`: `feuilleCaisse(donnees)` (pure: the layout above from a
  caisse, its entries with their solde, its totals and its répartition) and
  `classeurCaisses(db, caisseIds, aujourdhui)` (reads through the
  repositories: `listCaisses`, `listTransactions`, and a new
  `getDepensesParRubrique` in `db/stats.ts`, which `getCaisseStats` now uses
  too). No arithmetic on millimes outside `currency.ts`: every total comes
  from SQL, every solde from the running sum `listTransactions` already
  computes.

## Files — `src/features/sauvegarde/`

- `fichiers.ts` (pure): file names, what a file name says ("Sauvegarde du
  28/09/2026", "Copie avant restauration du 28/09/2026 à 15h02"), which files
  to delete to keep 10 + 5.
- `stockage.ts`: the `sauvegardes/` folder (list, write, read with a size
  limit — a file over 20 Mo is not a backup), the Excel file in the cache, the
  file picker. The only file importing `expo-file-system` and
  `expo-document-picker` for this feature.
- `partage.ts`: the only import of `expo-sharing`, required when used.
- `queries.ts`: `useExporterSauvegarde`, `useExporterExcel`,
  `useVerifierFichier`, `useRestaurer` (copy first, then replace; on success
  or failure every query is invalidated), `useSauvegardesLocales`.

## Screens

All text in French, same theme and components.

1. **Paramètres** — two new cards at the top, before the rubriques (his only copy is on this phone until he exports it):
   - **Sauvegarde**: "Toutes vos données sont uniquement sur ce téléphone.
     Faites une sauvegarde régulièrement et envoyez-la ailleurs (Drive,
     WhatsApp, e-mail…) : si le téléphone est perdu, c'est elle qui permet de
     tout retrouver." · "Dernière sauvegarde : le 28/09/2026" · **Exporter une
     sauvegarde** (then the share sheet; afterwards "Sauvegarde enregistrée :
     ferme-backup-2026-09-28.json — 412 opérations, 18 ventes…") ·
     **Restaurer une sauvegarde**.
   - **Export Excel**: "Les caisses au format Excel (Date, Désignation,
     Rubrique, Entrée, Dépenses, Solde), à ouvrir ou à envoyer au comptable." ·
     **Exporter en Excel** → a sheet "Quelles caisses ?":
     "Toutes les caisses (une feuille par caisse)", then each caisse with its
     number of opérations. No caisse → the button says there is none.
2. **Restaurer une sauvegarde** (stack screen):
   - A warning at the top: restoring **replaces** everything on the phone.
   - **Choisir un fichier…**, then **Sauvegardes sur ce téléphone** (each with
     its date and size, "Restaurer" and "Envoyer").
   - Once a file is checked — **Aperçu**: "Sauvegarde du 28/09/2026 à 15:02 ·
     Android · version 1.0.0", then a table *Sauvegarde* / *Téléphone*: Caisses, Opérations, Rubriques, Sites de vente, Ventes,
     Clients, Approvisionnements, Fournisseurs, Crédits, Paiements. The red
     **Remplacer mes données par cette sauvegarde** → dialog "Remplacer toutes
     les données ?" naming the phone's current opérations, ventes,
     approvisionnements and crédits, and saying a copy of them is kept →
     "Remplacer".
   - A file that fails the check shows why, and "Rien n'a été modifié".
   - Done: "Sauvegarde restaurée" with the restored counts and the name of the
     copy kept; **Retour à l'accueil**.
3. **Photo field** — a photo or PDF whose file is not on this phone shows
   "Photo absente de ce téléphone" (the entry keeps its reference; "Retirer"
   still works).

## Testing

- **Backup repository (TDD, real SQLite)** on the hand-computed farm
  (`test-utils/fermeDeTest.ts`): the 11 tables and nothing else
  (`diagnostic_ping` excluded), every column, rowid order, counters, control
  sums equal to SQL sums, versions; JSON text round trip. **Round trip into
  the same database and into a fresh migrated one**: every table and
  `sqlite_sequence` identical, the next id continues after the backup's
  counter, soldes / site totals / credit totals unchanged. Refusals — not
  JSON, another JSON, newer format, newer schema, a missing table, an extra
  or missing column, a text amount, a decimal amount, a control that does not
  match, a dangling foreign key, two caisses with one name, a statut that
  contradicts its amounts — each leaves the target database byte for byte as
  it was. An **older (v3) backup** is migrated on the way in. A failure in
  the middle of `remplacerDonnees` rolls everything back. A backup of a
  freshly installed app restores to the same.
- **Pure**: `millimesEnDecimal`, `sommeMillimes`, `serieExcel`, sheet names,
  file names and retention, XML escaping, column letters.
- **Excel** (unzipped in Jest with fflate): the parts a spreadsheet needs, the
  shared strings, the styles; the test farm's "Céréales" sheet cell by cell —
  header, dates, blank zero amounts, the formula chain and each cached solde =
  `listTransactions`, Total = `getCaisse`, Répartition = the stats breakdown,
  a rubrique name with quotes and wildcards; an empty caisse; a caisse with only entrées; a
  memo line; the all-caisses workbook (one sheet each, legal unique names).
- **LibreOffice** (`scripts/export_check/recalc_check.sh`, run in the build
  session): the test farm's workbook, cached values removed, recalculated by
  LibreOffice Calc: every recalculated cell equals the app's cached value;
  and opened as is: it loads and reads back. Rendered to an image to compare
  with the reference sheet by eye.
- **Hermes** (`scripts/export_check/hermes_check.sh`): the workbook bytes and
  the backup JSON produced under a Hermes VM equal Node's.
- **Screens (real SQLite, natives faked)**: Paramètres exports (file written,
  share called, message); the restore screen — preview numbers, cancelling
  the dialog changes nothing, confirming writes the copy then restores and
  returns to the Accueil, a bad file shows its reason and changes nothing.
- **Self-check on the phone**: 10 → **12 checks** — "Sauvegarde puis
  restauration" (the scratch database after the other checks, exported to
  JSON text, restored into another scratch database: every table and counter
  equal) and "Export Excel d'une caisse" (the autotest caisse's workbook: the
  cached soldes equal `listTransactions`, the formulas chain).
- **Bundle**: `npx expo export --platform android` (Hermes bytecode).
- **Device**: walkthrough on the A34 (see the plan, Task 7): snapshot first,
  export and compare with SQL, restore into the same database, restore into a
  fresh install on an emulator (never by clearing the farmer's phone), open
  the Excel file, database check before and after, every table compared.

## Out of scope

Merging a backup into existing data (open question 17); photos in the backup
(open question 16); a reminder to back up (open question 18); exporting
ventes, achats or crédits to Excel; a summary sheet ("TOTAL CAISSES") in the
workbook; importing the `reference/` workbooks (R2: never).
