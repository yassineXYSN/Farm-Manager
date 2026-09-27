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
- **Camera/image capture:** `expo-camera` and/or `expo-image-picker` (camera
  + gallery + file picker for PDFs).
- **On-device OCR:** `@react-native-ml-kit/text-recognition` (Android: Google
  ML Kit; iOS: Apple Vision, same JS API). Native module → requires the
  custom dev client, confirmed above.
- **PDF handling:** OCR libraries operate on images, not PDFs. v1 scope:
  photograph the invoice directly (primary use case for a farmer in the
  field). If a PDF is picked from files instead of photographed, store and
  display it as an attachment without auto-extraction; auto-fill is skipped
  and the user fills the form manually. Revisit PDF-to-image rendering
  (e.g. rendering a PDF page in a WebView and capturing it) as a stretch goal
  later — don't let it block v1.
- **Charts:** `react-native-gifted-charts` or `victory-native` for the
  statistics screens.
- **Notifications:** `expo-notifications` for local (on-device, no server)
  reminders on upcoming credit due dates.
- **Backup/export:** `expo-file-system` + `expo-sharing` to write a JSON
  backup / Excel export to disk and open the native share sheet. Excel
  writing via `xlsx` (SheetJS) or `exceljs`.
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
        schema.ts
        migrations/
        caisses.ts
        ventes.ts
        approvisionnement.ts
        credits.ts
        rubriques.ts
        backup.ts
      features/
        caisses/               # screens + components for the caisse module
        ventes/
        approvisionnement/
        credits/
        scan/                  # camera capture + OCR + review screen
        stats/
        settings/
      navigation/
      components/              # shared UI (buttons, inputs, list rows...)
      utils/
        ocr/                   # field-extraction heuristics over raw OCR text
        currency.ts             # dinar formatting helpers
        dates.ts
      types/
    assets/
```

## Data model

SQLite tables (types abbreviated; use proper migrations, not just CREATE TABLE
IF NOT EXISTS, so the schema can evolve safely):

```
caisses
  id, nom, description, created_at

rubriques
  id, nom, sens ['entree' | 'depense' | 'les_deux'], caisse_id (nullable = global)

transactions
  id, caisse_id FK, date, designation, rubrique_id FK nullable,
  entree REAL default 0, depense REAL default 0, note, photo_uri nullable,
  created_at
  -- solde is NOT stored; compute as a running sum ordered by (date, id)
  -- per caisse, so edits/deletes never leave a stale balance.

sites_vente
  id, nom, created_at

clients
  id, nom, telephone nullable

ventes
  id, site_id FK, date, montant REAL, client_id FK nullable,
  montant_credit REAL default 0, note, created_at
  -- montant_credit > 0 spins up a linked row in `credits` (type='client')

fournisseurs
  id, nom, telephone nullable, adresse nullable

approvisionnements
  id, source ['interne' | 'externe'],   -- "de notre société" / "hors société"
  date, produit, quantite nullable, unite nullable, valeur REAL,
  num_bon_livraison nullable, fournisseur_id FK nullable,
  mode_paiement ['comptant' | 'credit'], photo_uri nullable,
  ocr_raw_text nullable, created_at
  -- mode_paiement = 'credit' spins up a linked row in `credits` (type='fournisseur')

credits
  id, type ['client' | 'fournisseur'],
  contrepartie_nom,                      -- denormalized name snapshot at creation time
  client_id FK nullable, fournisseur_id FK nullable,
  source_type ['vente' | 'approvisionnement'], source_id,
  montant_total REAL, montant_paye REAL default 0,
  date_creation, date_echeance nullable,
  statut ['ouvert' | 'partiel' | 'solde'],
  created_at

paiements_credit
  id, credit_id FK, date, montant, note, created_at
```

Notes:
- `rubriques` and `fournisseurs`/`clients` are user-extensible lookup tables,
  seeded with the categories/names visible in the reference Excel files
  (e.g. "mazout", "manœuvre", "location", "réparation et entretien",
  "alimentation caisse") but never hardcoded as an enum in code.
- `statut` on `credits` is derived from `montant_paye` vs `montant_total` —
  keep it as a stored column for fast list filtering, but always recompute it
  in the same transaction that inserts a `paiements_credit` row, never let it
  drift independently.
- Every entity that can carry a photo (`transactions`, `approvisionnements`)
  stores a local file URI under the app's document directory, not the image
  bytes in SQLite.

## OCR pipeline

1. User taps "Scanner une facture" from the Approvisionnement (or a general
   transaction) screen.
2. Capture via `expo-camera` (or pick existing photo via
   `expo-image-picker`).
3. Run `@react-native-ml-kit/text-recognition` on the captured image →
   raw text blocks with bounding boxes.
4. `utils/ocr/extractFields.ts`: heuristic parsing over the raw blocks —
   - Date: regex for `dd/mm/yyyy`, `dd-mm-yyyy`, `dd.mm.yy` patterns.
   - Montant/valeur: numeric tokens near keywords "TOTAL", "MONTANT",
     "NET À PAYER"; fall back to the largest currency-like number found.
   - Num bon de livraison: line containing "BL", "Bon de livraison", "N°"
     followed by a short alphanumeric token.
   - Fournisseur: candidate = first text block / largest font block (often
     letterhead), left as a suggestion, always editable.
5. Navigate to a review form pre-filled with the guesses + the photo shown
   alongside for visual comparison. Nothing is saved until the user confirms.
6. On save: write the `approvisionnements` row (or `transactions` row),
   store the photo URI, store the raw OCR text for future re-parsing/tuning.

## Backup / export / import

- **Export backup:** serialize all tables to one JSON file
  (`ferme-backup-YYYY-MM-DD.json`), write to
  `FileSystem.documentDirectory`, then open the share sheet
  (`expo-sharing`) so the user can save it to Drive/WhatsApp/email/SD card.
- **Restore backup:** pick a previously exported JSON file, wipe or merge
  (ask the user) into the local SQLite DB. This is also the migration path
  from the Samsung phone to a future iPhone: export on Android, install the
  iOS build, import the same JSON.
- **Excel export:** generate a workbook mirroring the familiar
  Date/Désignation/Rubrique/Entrée/Dépenses/Solde layout per caisse, so the
  farmer (or an accountant) can still open something Excel-shaped if wanted.
- **Legacy import (nice-to-have, later phase):** a guided importer reading
  `reference/caisse 2025 - 2026.xlsx` and `reference/vente vigne 2026.xlsx`
  structure (sheet per caisse/site, fixed header row) into the new schema,
  so the 2025-2026 season isn't lost. Build and test against the actual
  reference files.

## Navigation / screens map

- **Accueil (Dashboard):** solde per caisse, total créances (owed to us),
  total dettes (owed by us), quick-add buttons.
- **Caisses:** list → detail (transactions list with running solde, filter by
  rubrique/date, add/edit transaction).
- **Ventes:** list of sites → detail (daily sales, credit given, running
  totals).
- **Approvisionnement:** two tabs (Notre société / Hors société) → list →
  detail/edit; "Scanner une facture" entry point.
- **Crédits:** unified list of open credits (client + fournisseur), filter by
  overdue/upcoming, record a partial payment.
- **Statistiques:** per-module charts + a global overview.
- **Paramètres:** manage rubriques/fournisseurs/clients, backup/restore,
  Excel export, (later) legacy import.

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

Raised by the reference workbooks (see "Reference workbooks" above). Each
has a working assumption so the build keeps moving:

- **Funding caisse vs project caisses.** In Excel, money comes in through
  one "Alimentation caisse" sheet and goes out through per-project sheets,
  so every project caisse has a negative solde. *Assumption:* keep the same
  shape — separate caisses, negative soldes allowed — and add a consolidated
  "Total caisses" (sum of every solde, the footer's 19.5 DT) to the
  Accueil dashboard in Phase 7. *Ask:* is that consolidated figure the one he
  actually watches?
- **Who funded an entrée ("apporteur").** The `Caisse` sheet records who put
  the money in (association / Amine / Abouda) in an unlabeled column, and
  the footer totals it per person. The `transactions` table has nowhere to
  put this. *Assumption:* add an optional `apporteur` text column to
  `transactions` in Phase 1 (cheap, needed to reproduce those totals). The
  partner profit split ("Part de chacun", "Bénéfice" ÷ 2, "Avances") is
  **not** planned. *Ask:* do they want that split in the app?
- **Transfers between ledgers.** Moving money from the grape recette into the
  Alimentation caisse is typed twice today. *Assumption:* v1 keeps it manual
  (an entrée in one caisse, a dépense in the other). A linked "virement entre
  caisses" can come later if he wants it.
- **Which rubriques to seed.** There are two lists: what he actually types
  (with spelling variants) and the tidier list in the "Répartition des
  dépenses" footers. *Assumption:* seed the typed ones with variants merged
  (mazout/"mazout ", divers/"divert", Manœuvre/manœuvres, trailing spaces
  dropped) plus the footer categories not already covered (Semences, Engrais,
  Pesticides, Pièces de rechange, STEG, Transport, Construction, Palissage,
  Plantation, Loyer, Frais moisson, Eau d'irrigation…). "manœuvre" and
  "main-d'œuvre" stay separate since both are used in the same sheet.
  *Ask:* let him prune the list once he sees it.
- **What a vente's amount means.** Excel's "vente du jour" is cash received
  (repayments included). The app model records a sale's full value
  (`montant`) with the unpaid part in `montant_credit`, and repayments as
  `paiements_credit` rows, so each number lives in one place. *Assumption:*
  site screens show both "Total ventes" (value sold) and "Total encaissé"
  (cash in, repayments included — the Excel figure). Free-text notes like
  "après paiement ouvriers" go in `note`. *Ask:* which total he expects to
  see first.
- **`Depense recette`.** *Assumption:* no dedicated module; he creates a
  caisse such as "Recette vente vignes" and records the distributions as
  dépenses. *Ask:* whether the recette should instead be fed automatically
  from the Ventes totals.
