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
