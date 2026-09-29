# Architecture

## Feasibility summary

Yes, this is feasible with a solo/small build, in stages:

- A cross-platform mobile app that replaces the Excel sheets with real forms,
  running totals, and search/filter is standard CRUD-app work — low risk.
- Local, offline, on-device storage (no backend) removes the biggest cost and
  complexity source (auth, servers, hosting, sync bugs) — this was a
  deliberate simplification the user chose.
- On-device invoice OCR (text recognition) is mature and free (Google ML Kit
  on Android, Apple Vision on iOS, both wrapped by the same RN library) — the
  hard part is not "can we read text off a photo", it's "can we reliably map
  raw OCR text to the right fields" (which invoice line is the total, which
  is the date, which is the delivery note number). That mapping will never be
  100% reliable across arbitrary supplier invoice layouts — this is why the
  product design always routes scans through an editable confirmation screen
  rather than promising full automation. This is a realistic, working
  pattern, not a limitation unique to this project.
- Cross-platform via React Native/Expo means the Android app built now shares
  ~95%+ of its code with a future iOS build; the remaining gap is generally
  the native OCR module needing an iOS-side build (same JS API, Expo/EAS
  handles the native compilation), not a rewrite.

## Tech stack

- **React Native + Expo** (TypeScript), using an **Expo custom dev client**
  (`npx expo prebuild`, then EAS Build or local Android Studio build) instead
  of Expo Go — required because on-device OCR is a native module not present
  in the stock Expo Go app.
- **Navigation:** `@react-navigation/native` (bottom tabs + stack).
- **Local database:** `expo-sqlite`. Thin repository layer per module
  (`db/caisses.ts`, `db/ventes.ts`, `db/approvisionnement.ts`,
  `db/credits.ts`) — screens call repository functions, never raw SQL.
- **State/data fetching:** React Query (`@tanstack/react-query`) over the
  SQLite repositories for caching/invalidation, or plain React
  context + hooks if the team prefers less dependency weight — either is
  fine, pick one and stay consistent.
- **Camera/image capture:** `expo-image-picker` for the photo attached to an
  entry (camera or gallery, Phase 2). For scanning an invoice (Phase 6, R12):
  `@dariyd/react-native-document-scanner`, which wraps **Google ML Kit
  Document Scanner** on Android (delivered by Google Play services) and
  **Apple VisionKit** on iOS — page detection, auto-capture, straightening,
  crop, filters, gallery import, several pages.
- **On-device OCR:** `@react-native-ml-kit/text-recognition` (Android: Google
  ML Kit, Latin model bundled in the APK; iOS: Google ML Kit pods, same JS
  API). Native module → requires the custom dev client, confirmed above.
- **PDF handling (R13, Phase 6):** OCR reads images, not PDFs. A PDF picked
  with `expo-document-picker` has its first 3 pages rendered to images
  2 000 px wide (`react-native-pdf-to-image`: Android `PdfRenderer`, iOS
  PDFKit), then read like photos; the PDF itself is kept as the entry's
  document. PDFs over 15 Mo are refused. The PDF's own text layer is not
  used (every PDF goes through OCR, scanned or not).
- **Charts (R15, Phase 7):** `react-native-gifted-charts` (MIT), drawn with
  `react-native-svg`, plus `expo-linear-gradient`, which its bar charts load
  at import. Only `features/stats/MoisChart.tsx` imports it; the Statistiques
  screen is loaded when first opened and each chart sits behind an error
  boundary, so a dev client without these modules still runs the app.
- **Notifications:** `expo-notifications` for local (on-device, no server)
  reminders on upcoming credit due dates (R8). The app keeps no notification
  ids: after any change it cancels all its scheduled reminders and schedules
  those the open credits call for (`features/credits/rappels.ts`). Android
  gets an inexact, doze-safe alarm (the module does not ask for exact
  alarms), so a reminder may come a few minutes after the hour.
- **Backup/export (Phase 8):** `expo-file-system` writes the JSON backup and
  the Excel file, `expo-sharing` ~57.0.22 (native, SDK 57's) opens the share
  sheet — required only when a file is shared (`features/sauvegarde/partage.ts`);
  `expo-document-picker` picks a backup to restore. (Since Phase 6 the app
  needs the rebuilt dev client to start at all: Expo's Metro config has
  `inlineRequires` off, so Phase 6's native modules are loaded at start —
  open question 7.) Excel files come from a small SpreadsheetML writer
  (`utils/xlsx.ts`) zipped with `fflate` 0.8.3 (MIT, plain JavaScript, same
  bytes under Hermes as under Node): SheetJS (`xlsx` 0.18.5 on npm) cannot write
  styles and is unmaintained there, `exceljs` needs Node's streams and Buffer
  (decision R18).
- **Name and icon (Phase 9):** the app is called **Firemti** on the phone
  (`app.json` name and slug). Its Android package `com.gestionferme.app`, the
  `gestionferme` scheme, the database file `gestion-ferme.db` and the backup
  format `gestion-ferme-sauvegarde` keep the first name: a new package would
  install a second, empty app beside his, a new file name would open an empty
  database, a new format marker would refuse every backup already made. The
  icons come from `scripts/icon/make_icons.py` (the logo inside Android's
  adaptive-icon safe zone, a monochrome glyph for themed icons and the
  notification icon, the launch image); `expo-splash-screen` ~57.0.9 (native,
  SDK 57's) shows the logo on white at launch.
- **No backend, no auth, no cloud service of any kind in v1.**

## Folder structure (proposed)

```
gestion-ferme-app/
  reference/                  # the two source Excel files (already added)
  CLAUDE.md
  ARCHITECTURE.md
  TASKS.md
  app/                         # Expo app (app.json, App.tsx, etc.)
    src/
      db/                      # SQLite schema, migrations, repositories
        types.ts               # the Db interface repositories take (expo-sqlite or better-sqlite3 in Jest)
        client.ts              # open + configure + migrate
        migrate.ts             # PRAGMA user_version migration runner
        migrations/            # 001_schema.ts, 002_seed_rubriques.ts, … (append only)
        seed/rubriques.ts      # default rubriques + merged spelling variants
        caisses.ts
        transactions.ts        # caisse entries + running solde
        rubriques.ts
        ventes.ts              # sites, clients, ventes, site totals
        approvisionnement.ts   # fournisseurs, approvisionnements
        credits.ts             # credits linked to ventes/appro, repayments
        stats.ts               # read-only sums for Statistiques and the Accueil (Phase 7)
        diagnostics.ts, selfTest.ts   # Paramètres → "Vérifier la base de données"
        backup.ts              # backup / check / restore, generic over the schema (Phase 8)
        baseVide.ts            # a scratch in-memory database (expo-sqlite, new connection)
      features/
        caisses/               # screens + components for the caisse module
        ventes/
        approvisionnement/
        credits/
        scan/                  # scanner / OCR wrappers, lecture.ts pipeline, applyScan.ts, scan UI
        stats/                 # Statistiques: three views, month chart (the only chart import), ranked bars
        accueil/               # the dashboard and its quick-add buttons
        sauvegarde/            # Phase 8: backup / restore / Excel screens, files, sharing, caisse sheets
        settings/
      navigation/
      components/              # shared UI (buttons, inputs, list rows...)
      utils/
        ocr/                   # field-extraction heuristics over raw OCR text (pure, Hermes-safe)
        pdf.ts                 # pick a PDF, render its pages (the only PDF native imports)
        photos.ts              # pick / persist / delete entry photos and documents
        currency.ts             # millimes <-> dinars: the only conversion point
        dates.ts
        xlsx.ts                 # .xlsx writer (fflate), pure
      types/
    assets/
```

## Data model

SQLite tables (types abbreviated; use proper migrations, not just CREATE TABLE
IF NOT EXISTS, so the schema can evolve safely):

```
caisses
  id, nom (unique), description nullable, created_at

rubriques
  id, nom, sens ['entree' | 'depense' | 'les_deux'], caisse_id (nullable = global),
  created_at

transactions
  id, caisse_id FK, date, designation, rubrique_id FK nullable,
  entree_millimes INTEGER default 0, depense_millimes INTEGER default 0,
  apporteur nullable,                    -- who put the money in: "association", "Amine", "Abouda"…
  note nullable, photo_uri nullable, created_at
  -- a row has an entrée or a dépense (or neither, for a memo line), never both
  -- solde is NOT stored; compute as a running sum ordered by (date, id)
  -- per caisse, so edits/deletes never leave a stale balance.

sites_vente
  id, nom (unique), created_at

clients
  id, nom (unique), telephone nullable, created_at

ventes
  id, site_id FK, date, montant_millimes INTEGER, client_id FK nullable,
  montant_credit_millimes INTEGER default 0, note nullable, created_at
  -- montant = full value of what was sold; montant_credit = the part not
  -- paid on the day (0 ≤ credit ≤ montant). Cash on the day = montant − credit.
  -- montant_credit > 0 requires a client and spins up a linked row in
  -- `credits` (type='client'). Repayments are `paiements_credit` rows
  -- against that credit — never a new vente.

fournisseurs
  id, nom (unique), telephone nullable, adresse nullable, created_at

approvisionnements
  id, source ['interne' | 'externe'],   -- "de notre société" / "hors société"
  date, produit, quantite REAL nullable, unite nullable,
  valeur_millimes INTEGER, num_bon_livraison nullable, fournisseur_id FK nullable,
  montant_credit_millimes INTEGER default 0,   -- 0 = comptant, = valeur = tout à crédit
  photo_uri nullable, ocr_raw_text nullable, note nullable, created_at
  -- montant_credit > 0 requires a fournisseur and spins up a linked row in
  -- `credits` (type='fournisseur'). Replaces the earlier binary
  -- mode_paiement column: CLAUDE.md requires that "any sale or procurement
  -- entry can be partially or fully à crédit". The form can still offer a
  -- comptant / crédit switch; "comptant" just means credit = 0.

credits
  id, type ['client' | 'fournisseur'],   -- UI: "On nous doit" / "Nous devons" (R9)
  contrepartie_nom,                      -- denormalized name snapshot at creation time
  client_id FK nullable, fournisseur_id FK nullable,
  source_type ['vente' | 'approvisionnement'] nullable, source_id nullable,
                                         -- both set (linked) or both null (standalone); unique pair
  motif nullable,                        -- what a standalone credit is for ("avance", "raisin"…)
  montant_total_millimes INTEGER, montant_paye_millimes INTEGER default 0,
  date_creation, date_echeance nullable,
  statut ['ouvert' | 'partiel' | 'solde'],
  created_at
  -- Standalone credits (R2, Phase 5): not tied to a vente/appro, e.g. "Kefi
  -- owes 1700 DT" entered directly. Schema v1 had source_type/source_id
  -- NOT NULL; migration 4 rebuilt the table (with foreign keys off, see R2).
  -- A standalone credit's person is a client or a fournisseur row, found or
  -- created by name like the sales and purchases do, so R7 applies to it.

paiements_credit
  id, credit_id FK, date, montant_millimes INTEGER, note nullable, created_at
  -- recorded, corrected or deleted from the Crédits screens (R11); each
  -- change recomputes the credit's montant_paye and statut in its transaction

parametres
  cle TEXT PRIMARY KEY, valeur TEXT      -- the farmer's settings, carried by a backup;
                                         -- no row = default. Phase 5: rappel_jours_avant
                                         -- ('3'), rappel_heure ('08:00') — see R8
```

Notes:
- **Money is stored as whole millimes (INTEGER), never as REAL dinars.**
  1 DT = 1000 millimes, matching the 3-decimal `#,##0.000` format of his
  sheets. Integer sums are exact, so the running solde can never drift by a
  rounding error, however many rows a caisse has. Every money column ends in
  `_millimes`. The only place that converts between millimes and what the
  user sees or types is `src/utils/currency.ts` (parse "1 500,250" →
  1500250; format 1500250 → "1 500,250 DT"). Screens and repositories never
  divide or multiply by 1000 themselves; repositories reject non-integer
  amounts.
- Dates are `TEXT 'YYYY-MM-DD'` (a day, no time — his sheets never record a
  time); `created_at` is an ISO timestamp.
- `rubriques` and `fournisseurs`/`clients` are user-extensible lookup tables,
  never hardcoded as an enum in code. Clients (and, from Phase 4,
  fournisseurs) are created by the entries that name them and removed with
  the last one (R7). The default rubriques are seeded once
  by a migration (list and merged spelling variants in
  `src/db/seed/rubriques.ts`), so a default he deletes stays deleted.
  Deleting a rubrique keeps its entries, which become "sans rubrique" (a
  rubrique is a label, not a container); merging moves its entries into
  another rubrique, which becomes two-way if the two were on different
  sides (decision R4, Phase 2).
- `statut` on `credits` is derived from `montant_paye` vs `montant_total` —
  keep it as a stored column for fast list filtering, but always recompute it
  in the same transaction that inserts a `paiements_credit` row, never let it
  drift independently. When editing a single vente/approvisionnement, its
  credit cannot be reduced below what was already repaid.
- **Deleting a container cascades** (resolved decision R3): deleting a
  caisse, a site de vente, or anything else with entries under it deletes
  everything inside — entries, their linked credits and repayments, their
  photo files — after a confirmation dialog that states how many entries
  will be removed. It is never "blocked until empty".
- Site totals for Ventes, shown in this order on the site screen:
  **Total ventes** = Σ montant (value sold), then **Total encaissé** =
  Σ (montant − montant_credit) + Σ repayments on that site's credits (cash
  actually collected — the figure his Excel "Total en dinars" tracked).
- Every entity that can carry a photo (`transactions`, `approvisionnements`)
  stores a local file URI under the app's document directory, not the image
  bytes in SQLite. Since Phase 6 an approvisionnement's `photo_uri` may point
  to a PDF (a multi-page scan or a picked PDF): same folder, same deletion
  rule; the photo field shows it as a PDF tile and renders its pages to view.

## OCR pipeline

As built in Phase 6 (design: `docs/superpowers/specs/2026-09-28-phase6-scan-design.md`).

1. "Nouvel approvisionnement" opens on a card **"Scanner une facture"**:
   "Scanner la facture" (the document scanner), "Depuis la galerie"
   (`expo-image-picker`, the photo read as is — also the fallback when the
   scanner cannot start), "Fichier PDF" (`expo-document-picker`).
2. The scanner returns straightened page images (JPEG, long edge ≤ 2 400 px;
   several pages also as one PDF on Android); a PDF is rendered to page
   images. Each native module is imported by one wrapper only
   (`features/scan/scanner.ts`, `features/scan/texte.ts`, `utils/pdf.ts`).
3. `@react-native-ml-kit/text-recognition` reads up to 3 pages → blocks of
   lines with their boxes.
4. `utils/ocr/extractFields.ts` (pure, tested in Jest and replayed on the
   phone by "Vérifier la base de données"):
   - **Montant / valeur:** "Net à payer" > "Total TTC" / "Grand total" >
     "Total" / "Montant" (French and English labels); a line about HT, TVA,
     timbre, remise, FODEC, P.U., quantity, sous-total, balance, espèces,
     rendu… is never the total; money (decimals or a currency) before bare
     integers; the largest on the strongest label. A value printed apart
     from its label is found on the label's row (boxes; tolerant of a skewed
     photo), under it, or — for plain text — paired with it when a column of
     labels is followed by a column of values. No label: the largest amount
     written as money, away from phones, RIB, matricule fiscal and codes.
   - **Date:** the first date labelled "Date", "Le", "Facture du"…, never
     one next to "échéance", "due", "validité"; else the first date. Day
     first (month first only when day first is impossible); `/ - .`, two-digit
     years, a year split by the OCR, French and English month names. Within
     2 years back, at most 1 day ahead.
   - **N° bon de livraison:** the token after "BL", "B.L", "Bon de
     livraison" (+ N°, Réf…), on the line or printed apart; a bare "N°" only
     on a bon de livraison (on a facture it is the invoice number).
   - **Fournisseur:** a supplier already in the app named on the document;
     else a "Fournisseur :" / "Seller:" label's value; else the letterhead
     (largest text near the top of page 1), never an address, phone, tax id,
     "Label : value" line or the client's block. A merged second column is
     cut after the first legal form (SARL, Ltd…).
5. `features/scan/applyScan.ts` pre-fills the **same purchase form** (R14):
   a field is filled only if it still holds what the form started with or
   what the previous scan put there. The document is pinned above the form
   (scroll, zoom full screen, fold away), a banner asks to check everything
   and names what was not read, and each filled field says "Lu sur la
   facture" until changed (then the value read stays offered as a chip).
   **Nothing is saved until "Enregistrer".**
6. On save: the `approvisionnements` row, the document copied into the app's
   photos folder (`photo_uri`: a JPEG, or a PDF for a multi-page scan or a
   picked PDF), and the raw text in `ocr_raw_text` (plain text, pages
   separated by a blank line; `utils/ocr/document.ts` can re-read it). The
   form shows it folded as "Texte lu sur la facture", selectable, with
   "Partager le texte"; replacing or removing the document drops it.

Tuning data: `reference/factures/` (the son's reference invoices, English /
Indian) and synthetic Tunisian documents spoiled like phone photos
(`scripts/ocr_bench/`), both through Tesseract as a stand-in for ML Kit, are
regression benches in `utils/ocr/__tests__/referenceBench.test.ts`. Real
Tunisian ML Kit text ("Partager le texte" during a walkthrough) is the next
fixture set to add: `utils/ocr/__fixtures__/telephone/` (one `.txt` per
invoice and its true fields in `attendus.json`, re-read by the same bench;
empty until the phone session).

## Backup / export / import

As built in Phase 8 (design: `docs/superpowers/specs/2026-09-28-phase8-sauvegarde-design.md`).
All three actions are in Paramètres, whose first card is the backup.

- **Export backup:** every table of the schema but `diagnostic_ping` (today
  the 11 of "Data model"), every column, every row in rowid order, the
  AUTOINCREMENT counters and a *contrôle* (rows and `_millimes` sums per
  table), read in one transaction (`db/backup.ts`), written as
  `ferme-backup-YYYY-MM-DD.json` in `documentDirectory/sauvegardes/` — under a
  temporary name, read back, then moved over the day's file — and the share
  sheet opens so he sends it to Drive / WhatsApp / e-mail. The file says what
  it is and what made it: `format: "gestion-ferme-sauvegarde"`,
  `versionFormat` 1 (its layout), `versionSchema` (`PRAGMA user_version`),
  `versionApplication`, `plateforme`, `exporteLe`. Amounts stay whole
  millimes. One row per line: readable in a text editor. **Photos are not in
  it** (files, not rows, and too big): entries keep their `photo_uri`, and on
  another phone the photo field says "Photo absente de ce téléphone" (open
  question 16; R17). The 10 latest exports and 5 latest pre-restore copies
  are kept on the phone; "Dernière sauvegarde" shows the latest export's date.
- **Restore backup:** **wipe and replace only, never merge** (R16). A file
  (the phone's picker, any type — or a backup kept on the phone) is parsed,
  its rows checked against its contrôle, then loaded into a scratch
  in-memory database built by the app's own migrations *at the backup's
  schema version* — every CHECK, UNIQUE and foreign key applies — read back
  value for value, and migrated to the app's version (so an older backup is
  upgraded by the same code that upgraded the phone; a newer one is refused:
  "Mettez l'application à jour"). Then a preview (backup vs phone, table by
  table), the red "Remplacer mes données par cette sauvegarde", a dialog
  naming what will be replaced, an automatic copy of the phone's data
  (`ferme-avant-restauration-…json`, the undo), and one transaction: delete,
  insert (foreign-key order read from the schema, foreign keys on), counters,
  every table read back and compared; any error rolls back ("Rien n'a été
  modifié"). Afterwards every query is refreshed and the app returns to the
  Accueil. This is also the migration path to a new phone or an iPhone: the
  file is all it needs, and the new phone's default rubriques are replaced by
  the backup's.
- **Excel export:** the caisses — all in one workbook, one sheet each (like
  `caisse 2025 - 2026.xlsx`), or one caisse alone — in the layout of his
  sheets (R18): title in B3, the period in E5, the description in C6, header
  row 7, columns B–I as his `Caisse` sheet (Date, Désignation, Rubrique,
  Apporteur, Entrée, Dépenses, Solde, Note), Times New Roman, the grey
  header, `#,##0.000`, a Total row and his "Répartition des dépenses". The
  Solde is his formula chain (`=F9-G9+H8`) carrying the app's running solde
  as its stored value (R18); the répartition uses `SUMPRODUCT(EXACT(…))`.
- **Checks:** `scripts/export_check/recalc_check.sh` (LibreOffice recomputes
  the workbook without its stored values: equal to the app's numbers) and
  `hermes_check.sh` (the backup JSON and the workbook bytes under Hermes =
  Node); "Vérifier la base de données" runs a backup round trip and an Excel
  export on the phone (12 checks).
- **Legacy import of his caisse sheets** (decision R19, reversing R2's
  "no legacy import"): Paramètres → "Importer depuis Excel".
  `utils/xlsxLecture.ts` reads the workbook (fflate + the sheet XML, cached
  values), `features/import/lectureCaisses.ts` finds each sheet's header and
  reads its operations, `db/importCaisses.ts` writes them in one
  transaction. A copy of the phone's data is written first
  (`ferme-avant-import-….json`).

## Navigation / screens map

- **Accueil (Dashboard, Phase 7):** each caisse's solde and **Total caisses**
  (open question 1), **Créances** · on nous doit and **Dettes** · nous devons
  with how many are late, Total ventes / Total encaissé, Total achats — each
  card opens its module, and each number comes from the function its module's
  own screen uses; quick-add buttons (opération, vente, approvisionnement,
  crédit); "Statistiques". No chart.
- **Caisses:** list → detail (transactions list with running solde, filter by
  rubrique/date, add/edit transaction).
- **Ventes:** list of sites → detail (daily sales, credit given, running
  totals).
- **Approvisionnement:** two tabs (Notre société / Hors société) → list →
  detail/edit; "Scanner une facture" entry point.
- **Crédits:** unified list of open credits (client + fournisseur), filter by
  overdue/upcoming, record a partial payment.
- **Statistiques (Phase 7):** a screen above the tabs, opened from the
  Accueil, from a caisse's header (its stats) and a site's header (the ventes,
  that site's months). Three views: **Caisses** (solde, dépenses by rubrique
  as ranked bars, month chart + table), **Ventes** (all sites, each site's
  Total ventes / encaissé / reste, ventes by month, "Qui nous doit le plus"),
  **Appro.** (both sides, "À qui nous devons", by fournisseur, produit and
  month, filtered by side). Design: `docs/superpowers/specs/2026-09-28-phase7-statistiques-design.md`.
- **Paramètres:** Sauvegarde (Exporter une sauvegarde, Restaurer une
  sauvegarde → its own screen), Export Excel, rubriques, credit reminders,
  "Vérifier la base de données".

## Reference workbooks (inspected in Phase 0)

Reproduce with `python scripts/inspect_reference.py`. What the two files in
`reference/` actually contain:

### `caisse 2025 - 2026.xlsx`

- Sheets `céréales`, `Vignes`, `SGR`, `Caisse`, plus an empty `Feuil1`.
  Each has a title ("CAISSE PROJET CEREALES ABOUDA & AMINE DEPENSES ET
  RECETTES"), a season line ("SAISON 2025-2026 du 15-09-2025") and the
  header `Date | Désignation | Rubrique | Entrée | Dépenses | Solde` (row 7;
  `SGR` is on row 11, shifted to columns D–J).
- Solde is a formula chain `=Entrée − Dépenses + Solde(row above)`: a
  running balance in row order, as the data model assumes.
- Amounts are dinars with 3 decimals (format `#,##0.000`, i.e. millimes).
- About half the rows have an **empty Date**, meaning "same day as the row
  above". Anything importing these sheets must carry the date forward.
- `céréales` (192 rows), `Vignes` (409) and `SGR` (64) contain **only
  dépenses — not a single entrée**. Their solde just goes negative
  (−162 886, −336 184.5 and −103 752 DT).
- `Caisse` (titled "Alimentation caisse") contains **only entrées**: 47 rows,
  602 842 DT, rubrique always "alimentation caisse". An unlabeled column E
  says **who put the money in** (`association`, `Amine`, `Abouda`); column I
  holds a free-text origin ("espece", "Ben Jdidia", "chèque sscc", "virement…").
- The `Caisse` footer reconciles everything: total alimentation − (dépenses
  céréales + dépenses vignes) = "reste", + solde SGR = "TOTAL CAISSES"
  (19.5 DT). It also splits results between the two partners ("Part de
  Amine", "Part de Abouda", "Bénéfice" ÷ 2, "Avances").
- Each project sheet ends with a "Répartition des dépenses" table: SUMIFS
  over a *different*, tidier category list (Matériels, Gasoil, Main d'œuvre,
  Location Engins, Réparation, Achats Divers, Dépenses extra, Engrais,
  Entretien, Pièces de rechange, STEG, construction, Transport, Semences,
  pesticides, loyer, frais Moisson, Zaket; `Vignes` adds Eau d'irrigation,
  plantes, palissage, plantation, sondage, station). The rows use other
  spellings, so these SUMIFS mostly return 0 — in `céréales` only 3 495 of
  162 886 DT gets categorized. **The per-rubrique breakdown he wanted is
  broken in Excel today**; a rubrique picker in the app fixes it.
- Rubriques actually typed in the rows (raw spellings, trailing spaces and
  typos included): `céréales` — Manœuvre 45, reparation et entretien 30,
  mazout 26, divers 22 (+ "divert" 3), main-d'œuvre 15, location 9, zakat 3,
  transport 2, steg, eau pour ttt, investissement, ammonitre, électricité.
  `Vignes` — manœuvres 134, reparation et entretien 90, divers 68, mazout 25,
  construction depot 17, zakat 13, irrigation 10, equipement 4, fumier 4,
  alimentation caisse am Md 2, fertilisation, location engin, matériel,
  palissage, steg, amenagement studio, eau. `SGR` — none at all (rubrique
  must stay optional).

### `vente vigne 2026.xlsx`

- Site sheets `Mehrine` and `Borj Touta`: `Date | vente du jour en dinars |
  Credit | Total en dinars | Total credits en dinars | Persone` (row 2).
  "Total en dinars" is the running sum of "vente du jour". "Total credits
  en dinars" is never filled in; "Persone" once.
- **The Credit column is free text**: "kefi :1700 d", "chokri belhadj
  :1100", "remboursement kefi 1700", "après paiement ouvriers", once a bare
  number (240). Name, amount, repayments and unrelated notes all share it —
  this is the credit-tracking pain point in the flesh.
- A day with only "kefi :1700 d" and no vente du jour, and repayment rows
  ("remboursement kefi 6300") whose amount **is** in vente du jour, show that
  **"vente du jour" = cash received that day, repayments included.**
- `Borj Touta` has stray keystrokes far to the right (N1=3, AM1="4r(＾▽＾)",
  AN1=36204540…). Only columns B–G are meaningful.
- A third sheet, **`Depense recette`**, is not covered by this document:
  "MONTANT DU RECETTE" = total of both sites (359 495 DT), then a
  DATE / DESIGANTION / MONTANT list of where the grape money went — Amine,
  Abouda, zakat, "alientation caisse", "caisse 2027 (Ben Jdidia)" — and
  "RESTE EN CAISSE" = recette − that list (7 985 DT). The "alientation
  caisse" amounts reappear as entrées in the `Caisse` sheet on the same
  dates (03/09 10 830, 05/09 3 800, 08/09 5 930): money moving between
  ledgers is entered twice, once in each workbook.

## Resolved decisions

Confirmed by the son on 2026-09-27 (they were raised at the end of Phase 1).

- **R1. Approvisionnements can be partially à crédit**, like ventes. Kept
  as built in Phase 1: `montant_credit_millimes` is the part still owed;
  "comptant" just means 0 owed.
- **R2. Standalone credits: yes. Legacy import: no** (the import part
  reversed by R19, 2026-09-29). A credit not tied to an
  in-app vente/approvisionnement (a verbal or off-app debt such as "Kefi
  owes 1700 DT") is a general feature, built in Phase 5 with the Crédits
  screens. The farmer restarts his bookkeeping fresh each season, so there
  is no 2025-2026 debt, balance or history to import: the Phase 8 legacy
  importer is dropped, and `reference/` stays a reference for field names
  and category values only.
  *Schema check:* schema v1 does **not** yet allow a standalone credit
  (`credits.source_type` and `source_id` are `NOT NULL`). Nothing else
  blocks it: repayments and statut work off the credit id, and site totals
  and vente/appro lists only join credits with `source_type = 'vente'` /
  `'approvisionnement'`, so standalone credits cannot leak into them.
  SQLite cannot drop a `NOT NULL` in place, so Phase 5 rebuilds the table.
  A probe on 2026-09-27 showed a plain rebuild inside the migration
  transaction fails at `COMMIT` when repayments exist, even with
  `defer_foreign_keys`: the repayments orphaned by `DROP TABLE credits`
  stay counted after the rename. SQLite's documented procedure works:
  `PRAGMA foreign_keys = OFF` *before* the transaction, rebuild,
  `PRAGMA foreign_key_check` must return nothing, commit, then
  `foreign_keys = ON`. So Phase 5 first gives `migrate.ts` a
  per-migration "foreign keys off" option, then adds the rebuild migration.
  *Done in Phase 5:* `Migration.foreignKeysOff` and migration 4, which also
  carries the table's AUTOINCREMENT counter over. A test replays the probe
  (the same rebuild with foreign keys on fails at COMMIT), and "Vérifier la
  base de données" replays the rebuild on a repaid credit with the phone's
  own SQLite.
- **R3. Deleting a container cascades after a confirmation that shows how
  many entries go with it** — a caisse, a site, or anything with entries
  under it. Not blocked until empty. `deleteCaisse` cascades (Phase 1);
  `deleteSite` cascades to its ventes, their credits and repayments since
  Phase 3.
- **R4. The 5 unmerged rubrique pairs stay separate**: Électricité / STEG,
  Eau / Irrigation, Fumier / Engrais, Équipement / Matériel, Loyer /
  Location. The farmer renames, merges or deletes rubriques himself in the
  app.

Confirmed by the son on 2026-09-27, while designing Phase 3:

- **R5. Repayments are recorded from Phase 5**, with the Crédits screens.
  Phase 3 shows a sale's credit read-only (reste à payer, statut); until
  then Total encaissé only counts what was paid on the day.
- **R6. Deleting a single sale whose credit already has repayments
  cascades** after a confirmation that names them ("Les 2 remboursements
  déjà reçus (3 000,000 DT) seront aussi supprimés."). Editing a sale still
  never drops repayments: its credit cannot be lowered below what was
  repaid, nor removed. Phase 4 applies the same rule to approvisionnements.
- **R7. A client exists only while a sale or a credit names them.** When a
  sale or a site is deleted, or a sale's client is changed or removed, a
  client left with no sale and no credit is deleted too, so a typo or a
  deleted test never lingers in the suggestions. Migration 3 removed the
  ones already orphaned (the Phase 3 walkthrough's test client). Phase 4
  applies the same rule to fournisseurs.

Confirmed by the son on 2026-09-27, while designing Phase 5:

- **R8. Credit reminders** arrive at an adjustable hour (default 08:00), an
  adjustable number of days before the due date (0–30, default 3), one per
  credit. If that moment has already passed when the credit is entered, the
  reminder comes at that hour on the due date; once overdue there is none
  (the Crédits list flags it in red). Both settings live in Paramètres. The
  notification permission is asked the first time there is something to
  remind of.
- **R9. The two sides of a credit are "On nous doit" and "Nous devons"**
  (type client / fournisseur) — a standalone debt can be owed by a worker
  or a neighbour, not only a buyer. The name field reads "Client /
  personne" or "Fournisseur".
- **R10. A fully paid credit leaves the Crédits list**; an "Afficher les
  soldés" switch shows the paid ones, greyed, after the others.
- **R11. A payment typed wrong can be corrected or deleted** from the
  credit's history; what is paid and the statut are recomputed in the same
  transaction.

Confirmed by the son on 2026-09-28, while designing Phase 6:

- **R12. Scanning is CamScanner-like, reused from open source**, not a
  hand-made camera screen: `@dariyd/react-native-document-scanner` (MIT),
  i.e. Google ML Kit Document Scanner on Android and Apple VisionKit on iOS
  — page detection, auto-capture, straightening, crop, filters, gallery
  import, several pages. Compared with `react-native-document-scanner-plugin`
  (same engines, no gallery import, one output format) and Infinite Red's
  (Android only). The library declares location permissions for a feature
  the app does not use: removed with `android.blockedPermissions`.
- **R13. PDF invoices are supported**: picked from the phone's files, their
  first 3 pages rendered and read like photos, the PDF kept as the purchase's
  document.
- **R14. A scan is checked on the purchase form itself**, the document pinned
  above it, each read field marked "Lu sur la facture"; a scan never
  overwrites what he typed, and nothing is saved before "Enregistrer".

Decided in Phase 7 (2026-09-28), as the Phase 7 brief asked — to review
with the son like the rest of the Phase 7 design:

- **R15. Charts: `react-native-gifted-charts`** 1.4.78 (MIT) on
  `react-native-svg` 15.15.4 and `expo-linear-gradient` ~57.0.2 (SDK 57's own
  versions). Both candidates are SDK 57-compatible; `victory-native` 42 was
  rejected because it needs Skia, Reanimated 4 with worklets (a Babel plugin
  for the whole app) and Gesture Handler — four native modules and several
  Mo of Skia for a few bar charts — and Skia needs its own mocks in Jest.
  gifted-charts is JavaScript over SVG and renders in Jest as is (its core
  package ships ES modules: `package.json` → `jest.transformIgnorePatterns`).
  Its bar charts `require` a gradient package at load time and throw without
  one, hence `expo-linear-gradient`. The two native modules need one
  dev-client rebuild — the same one Phase 6 is waiting for.

Decided in Phase 8 (2026-09-28), as the Phase 8 brief asked — to review
with the son like the rest of the Phase 8 design:

- **R16. A restore replaces all the phone's data; it never merges.** Rows
  have no identity shared between two phones (ids are each phone's own
  counters, no UUID). The lookup tables could be matched by name, but the
  entries cannot: two genuine "Manœuvre, 50 DT" on the same day are ordinary,
  so matching by content would drop one and not matching would duplicate
  every entry when he restores the phone's own older backup — either way the
  Solde would be silently wrong. A safe merge needs a UUID on every row (a
  migration) and a rule for a row changed on both sides: open question 17.
  The replace is guarded by a scratch-database check, a preview, the red
  button, a dialog, an automatic copy of the phone's data and one
  transaction compared on read-back.
- **R17. The backup is the database, not the photos.** One JSON file of
  every table (versioned: `versionFormat`, `versionSchema`), amounts in
  millimes as stored. Photos (1–2 Mo each, PDFs up to 15 Mo) would make it
  too big to send by WhatsApp or e-mail and to read back on the phone in one
  piece; the invoice text read by the scan (`ocr_raw_text`) is a column, so
  it is in. Open question 16.
- **R18. Excel: his layout, a live Solde, our own writer.** The Solde cells
  are his formula chain *and* carry the app's running solde as their stored
  value: Excel recalculates on opening (`fullCalcOnLoad`) and stays live when
  the accountant edits a row, while viewers that do not calculate (WhatsApp
  or Drive previews, LibreOffice by default) show the app's own number. The
  répartition uses `SUMPRODUCT(EXACT(rubriques; "nom") * dépenses)`, not his
  `SUMIFS`: SQLite's NOCASE only folds ASCII, so "Électricité" and
  "électricité" can both exist and `SUMIFS` would count each in both rows,
  and it reads `*`, `?`, `~` as wildcards — LibreOffice shows both faults
  when `SUMIFS` is put in. The writer is `utils/xlsx.ts` on `fflate` (see
  Tech stack).
- **R19. His caisse workbook can be imported** (2026-09-29, the son: "make
  a way to import old data from excel sheets … he could do it easily"). This
  reverses R2's "legacy import: no". Each sheet with a "Date | Désignation |
  Rubrique | Entrée | Dépenses" header (anywhere in the first 40 rows) is a
  caisse, read down to its "Total" row; a blank Date is the row above's; the
  unlabelled column between Rubrique and Entrée is the apporteur (his
  `Caisse` sheet), unlabelled columns after Solde are the note; a line with
  no amount is kept as a memo line, its rubrique text in the note (SGR's
  "achat beton — annulé"); a negative amount goes to the other side and a
  row with both an entrée and a dépense becomes two (neither happens in his
  file). The preview shows, per sheet, the operations, totals and solde next
  to "✓ Identique au solde de la feuille Excel", where it goes (a sheet goes
  into the caisse of the same name, "Vignes" into his "Vigne", else a new
  caisse), the rubriques used and created. Rubriques are matched by name and
  old spelling (`trouverRubrique`): his file needs no new one. An operation
  already in the target caisse (same day, désignation and amounts, counted
  as a multiset) is not written again, so a second import adds only what
  is new. On his file: 161 / 374 / 63 / 47 operations, soldes −162 886,
  −336 184,500, −103 752 and 602 842 DT, as Excel shows. The ventes workbook
  is not imported.
- **R20. A purchase de notre société can be paid from a caisse** (2026-09-29,
  the son). `approvisionnements.caisse_id` (migration 6) and
  `transactions.approvisionnement_id` link the purchase and its dépense.
  The dépense is the **full value**, credit included (the son's choice over
  "cash paid, then each repayment"): the caisse records what was bought,
  and a later repayment of the supplier credit is not a second dépense. It
  follows the purchase (edited, moved to another caisse, removed when the
  caisse is cleared, the side set to hors société or the purchase deleted)
  and cannot be edited or deleted on its own; deleting the caisse keeps the
  purchase without a caisse. Its rubrique is the one its product names
  ("Gasoil 200 L" → Mazout), else "Approvisionnement" (created once), so
  the caisse's breakdown by rubrique stays meaningful; the form can pick
  another.
- **R21. Three home-screen widgets open quick-add screens** (2026-09-29, the
  son: "so easy to use … he could do it while doing other things").
  `react-native-android-widget` (Android only; iOS would need WidgetKit):
  "+ Caisse", "+ Vente", "+ Achat", each a button opening
  `gestionferme://ajout/…?depuis=widget`. The son chose "the app opens on a
  small entry screen, Save returns him" over a floating window drawn over
  other apps (a second native screen outside React Native, fragile across
  One UI updates). The screens preselect the last caisse / site / side
  (`parametres`), open the number keypad on the amount, offer what he types
  most as one-tap chips (each with its last rubrique), take "Payé
  aujourd'hui" on credit (the rest is owed), and keep Enregistrer above the
  keyboard. Saved from a widget: the screen leaves the stack, a toast says
  what was saved, and `BackHandler.exitApp()` puts the app behind the home
  screen (Android 12+ keeps a root activity alive on Back).
- **R22. Updates keep his data, with a copy first.** The APK he installs is
  an update of the one he has: package `com.gestionferme.app`, the same
  signing key (the React Native template's debug keystore, checked before
  every install; a different key would force an uninstall, which deletes
  his data) and a higher `versionCode` (1.1.0 = 2). When a new version
  finds his database in an older layout, it first writes a full backup in
  that layout (`ferme-avant-mise-a-jour-v5-….json`, 3 kept, listed in
  "Restaurer une sauvegarde"), then migrates. Migrations only add.

## Open questions / assumptions to confirm with the user later

- Exact business distinction between "approvisionnement de notre société"
  (interne) vs "hors société" (externe) is assumed to be: interne = supplies
  moved between the farm's own projects/production, externe = purchased from
  outside suppliers. Confirm with the father once the module is in front of
  him — it's a label/filter, not a structural risk, easy to adjust.
- Whether quantité/unité (e.g. "20 L", "3 sacs") matters to him for
  approvisionnement — included as optional fields since useful for stats,
  but not in his original three requested fields (produit, valeur, num bon
  de livraison).

Raised by the reference workbooks (see "Reference workbooks" above).
**Points 1–5 are all ⏳ pending confirmation from the farmer.** The son
approved building on these assumptions in the meantime; revisit each one
with the farmer and update this list.

1. ⏳ **Funding caisse vs project caisses.** In Excel, money comes in
   through one "Alimentation caisse" sheet and goes out through per-project
   sheets, so every project caisse has a negative solde. *Built as:* the same
   shape — separate caisses, negative soldes allowed — plus a consolidated
   "Total caisses" (sum of every solde, the footer's 19.5 DT) on the Accueil
   dashboard. *Built in Phase 7:* under the caisses' soldes on the Accueil,
   captioned "Somme des soldes de toutes les caisses"; not yet shown to him.
   *Ask:* is that consolidated figure the one he actually watches?
2. ⏳ **Who funded an entrée ("apporteur") and the partner split.** The
   `Caisse` sheet records who put the money in (association / Amine /
   Abouda) in an unlabeled column, and the footer totals it per person.
   *Built as:* an optional free-text `apporteur` column on `transactions`
   (Phase 1). The partner profit split ("Part de chacun", "Bénéfice" ÷ 2,
   "Avances") is **not built** — no screen until he confirms he wants it.
   *Ask:* does he want the split in the app, and is free text right for the
   apporteur or should it be a fixed list of partners?
3. ⏳ **Rubrique names.** There are two lists: what he actually types (with
   spelling variants) and the tidier list in the "Répartition des dépenses"
   footers. *Built as:* one seeded rubrique per concept, with the variants
   merged (e.g. mazout / Gasoil / Gazoil → "Mazout"; Manœuvre / manœuvres /
   main-d'œuvre / Main d'oeuvre → "Manœuvre"; divers / divert / Achats
   Divers → "Divers"), plus the footer categories he never typed (Semences,
   Pesticides, Pièces de rechange, Frais moisson, Plantes, Plantation,
   Sondage, Station, Loyer, Dépenses extra…) as defaults he can delete.
   Full list and merges: `src/db/seed/rubriques.ts`. Note that
   "main-d'œuvre" and "Manœuvre" are both used in the same `céréales` sheet
   and are merged on the son's instruction. The five pairs left unmerged
   (Électricité / STEG, Eau / Irrigation, …) stay separate — resolved, R4.
   *Ask:* which defaults to delete and whether any merge is wrong — he can
   now fix either himself in the app (R4).
4. ⏳ **What a vente's amount means.** Excel's "vente du jour" is cash
   received (repayments included). *Built as:* each vente records the full
   value sold (`montant`) and the unpaid part (`montant_credit`); repayments
   are `paiements_credit` rows against the linked credit, never new ventes.
   The site screen shows **"Total ventes" first, then "Total encaissé"**
   (value sold before cash collected — the son's call). Free-text notes like
   "après paiement ouvriers" go in `note`. *Ask:* whether that order and
   those two totals match how he reads his sheet.
5. ⏳ **`Depense recette` and transfers between ledgers.** Moving money from
   the grape recette into the Alimentation caisse is typed twice today.
   *Built as:* no dedicated module; he creates a caisse such as "Recette
   vente vignes", records the distributions as dépenses, and enters
   transfers by hand on both sides as he does now. *Ask:* whether the
   recette should be fed automatically from the Ventes totals, and whether a
   linked "virement entre caisses" is worth building.

Raised by the Phase 5 walkthrough on the Galaxy A34 (2026-09-28):

6. ⏳ **A reminder can arrive up to an hour late.** Android schedules the
   credit reminders as inexact alarms (the app does not hold the exact-alarm
   permission): the 08:00 reminder of a due date showed a window of
   08:00–09:00 on the A34; short-range ones came within two minutes.
   *Built as:* inexact. *Ask:* is "some time between 8 and 9" fine, or
   should the app ask Android for exact alarms (a one-time "Alarmes et
   rappels" permission the farmer would grant in the phone's settings)?
7. ⏳ **The phone runs the development build.** The dev client loads the
   app's code from Metro on this computer over USB, so the app only works
   while Metro runs, and any code change reaches his phone at once — Phase
   5's migrations reached it that way before the walkthrough's snapshot (no
   harm: his data was intact). *Ask:* install a standalone release build
   (code inside the APK, updated only when the son decides) now rather than
   in Phase 9?
   *Found in Phase 8:* since Phase 6 this code **does not start on the
   phone's current dev client**: Expo's Metro config has `inlineRequires`
   off, so Phase 6's native modules (document picker, scanner, ML Kit) are
   loaded at start and throw when absent. Starting Metro with this branch
   before the rebuild would leave the farmer's app unable to open (his data
   untouched) until the dev client is rebuilt or Metro serves a pre-Phase 6
   checkout again.
   *Found in Phase 9:* the rebuild must start with `npm run prebuild --
   --clean`: `expo run:android` keeps an existing `android/`, so the name,
   icons, splash, notification icon and Phase 6's blocked location
   permissions would not reach the APK. The clean prebuild regenerates the
   standard React Native debug key (SHA-1 5E:8F:16:…:F6:25), the one the
   installed dev client is signed with; `scripts/device_check/device_check.sh
   signature` confirms it before installing, because a build signed with
   another key can only replace his app after an uninstall, which deletes
   his data.

Raised by Phase 6 (scan de facture), 2026-09-28 — built, not yet walked
through on the A34 (the build session ran in the cloud, without the phone):

8. ⏳ **The scanner comes from Google Play services.** Nothing is added to
   the APK, but Play services downloads the scanner the first time it is
   used (internet needed once; then fully offline — processing is always on
   the phone). *Built as:* if it cannot open, the app says so and "Depuis la
   galerie" reads a photo instead. *Check on the A34:* the first scan, with
   and without a connection.
9. ⏳ **"N°" alone is read as a BL number only on a bon de livraison.** On a
   facture it is the invoice's own number, so it is not put in "N° bon de
   livraison" (this document listed "N°" among the BL keywords; changed on
   purpose). *Ask:* does he want the facture number kept somewhere (the
   note)?
10. ⏳ **Valeur = "Net à payer"** (TTC plus timbre): what he pays. On an
    invoice where an acompte was already paid, "Net à payer" is only the
    remainder and he corrects the valeur. *Ask:* do his suppliers take
    acomptes?
11. ⏳ **The text-recognition library bundles its Chinese, Devanagari,
    Japanese and Korean models** with the Latin one (tens of Mo in the
    APK). Harmless in the dev build; worth trimming for the release build
    (Phase 9).
12. ⏳ **Dates are read day first**, always (a US invoice's 03/01/2021 reads
    as 3 January). Right for Tunisian documents; noted for imported ones.

Raised by Phase 7 (statistiques), 2026-09-28 — built, not yet walked through
on the A34 (the build session ran in the cloud, without the phone):

13. ⏳ **The statistics cover everything recorded**, with no date filter: he
    restarts his books each season (R2), so that is the season. *Ask:* does
    he want to look at one season or a date range once a second season is in
    the app (or will he start a fresh database, as with Excel)?
14. ⏳ **Statistiques is not a tab**: a button on the Accueil and a chart icon
    on a caisse and a site. Five tabs already fill the bar. *Ask:* does he
    find it?
15. ⏳ **The rubrique breakdown counts dépenses only.** His funding caisse is
    all "Alimentation caisse"; who put the money in (the apporteur) is open
    question 2. *Ask:* would he want the entrées broken down too?

Raised by Phase 8 (sauvegarde, restauration, export Excel), 2026-09-28 —
built, not yet walked through on the A34 (the build session ran in the
cloud, without the phone):

16. ⏳ **Photos are not in the backup** (R17). Restored on another phone, an
    entry says "Photo absente de ce téléphone"; the numbers, the invoice text
    and everything else come back. *Ask:* does he want the photos to follow
    too? It would be a second file ("Exporter les photos", a zip archive), not
    part of the JSON.
17. ⏳ **No merge** (R16). *Ask:* will anyone enter data on two phones at the
    same time (the son and the farmer), or move one caisse from one phone to
    another? Either needs a stable id on every row (a migration) before a
    merge can be safe.
18. ⏳ **Nothing reminds him to back up.** Paramètres shows the date of the
    last export, not whether it was sent off the phone (the app cannot know).
    *Ask:* a gentle reminder on the Accueil after N days without a backup?
19. ⏳ **The Excel export covers the caisses only**, as scoped. *Ask:* does the
    accountant also want the ventes, achats or crédits, or a "TOTAL CAISSES"
    summary sheet like his `Caisse` footer?
20. ⏳ **Photo paths are absolute** (`file:///data/user/0/com.gestionferme.app/
    files/photos/…`). On an iPhone the app's folder has another path — and iOS
    changes it on each reinstall or update — so stored photo paths would
    stop matching even on the same phone. *Before the iOS build:* store the
    photo's name relative to the photos folder (a migration), which would
    also let a future photo archive restore them.
