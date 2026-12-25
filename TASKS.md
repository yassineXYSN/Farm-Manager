# Build plan

Work phase by phase, in order. Don't start a phase until the previous one
runs on a real device (or emulator) without crashing. Keep the app in a
demoable state after each phase.

## Phase 0 — Scaffolding
- [x] `npx create-expo-app` with TypeScript template.
- [x] Set up `expo prebuild` + a custom dev client so native modules (camera,
      OCR, notifications) can be added in later phases without a rewrite.
- [x] Install navigation (`@react-navigation/native` + stack/bottom-tabs),
      confirm empty tab shell runs on device.
- [x] Set up `expo-sqlite`, open a DB connection, verify a trivial
      create-table/insert/select round-trip works on device.
- [x] Read both files in `reference/` with a script (Python/openpyxl or a
      Node xlsx lib) and dump their structure to confirm understanding before
      writing the schema — don't skip this, it's the ground truth.
- [x] Decide + set up state layer (React Query or context+hooks).

## Phase 1 — Data layer
- [x] All money stored as whole millimes (`INTEGER`, columns suffixed
      `_millimes`), never REAL dinars — see `ARCHITECTURE.md` → "Data model".
- [x] `utils/currency.ts`: the single place that parses typed dinars into
      millimes and formats millimes for display ("1 500,250 DT"). Unit-tested.
- [x] Create SQLite schema/migrations for all tables in `ARCHITECTURE.md` →
      "Data model" (including the optional `apporteur` on `transactions`).
- [x] Build repository functions per module (`db/caisses.ts`, `db/ventes.ts`,
      `db/approvisionnement.ts`, `db/credits.ts`, `db/rubriques.ts`).
- [x] Seed `rubriques` with the categories seen in `reference/caisse 2025 -
      2026.xlsx` (mazout, manœuvre, location, réparation et entretien,
      alimentation caisse, divers, etc.) as defaults, not hardcoded enums —
      spelling variants merged into one rubrique each, plus the extra
      "Répartition des dépenses" categories (open question 3).
- [x] Unit-test the running-solde calculation (order by date then id,
      cumulative sum) against a small fixture — this number is the whole
      point of the app, get it right and keep it right through edits/deletes.
- [x] On-device check: Paramètres → "Vérifier la base de données" also replays
      the solde / ventes / crédit scenarios on a scratch in-memory database
      with the phone's own SQLite (6/6 on the Galaxy A34).

## Phase 2 — Caisses module
- [x] Caisses list screen (create/rename/delete a caisse). Delete cascades
      after a confirmation stating the number of opérations (R3).
- [x] Caisse detail: transaction list with running solde shown per row,
      pull-to-refresh, filter by rubrique and date range.
- [x] Add/edit transaction form (date, désignation, rubrique picker with
      "add new" inline, entrée/dépense, optional note, optional photo).
- [x] Delete/edit recalculates solde correctly — test explicitly
      (repository tests + hook tests in `features/caisses/__tests__/queries.test.tsx`
      checking the list, the caisse card and the caisse list all refresh).
- [x] Rubriques screen (from Paramètres and the rubrique picker): rename,
      merge, delete — used ones leave their entries "sans rubrique" (R4).
- [x] On-device check (Galaxy A34, Android 16, dev client rebuilt with the
      camera/photo and date picker modules): full walkthrough on a test
      caisse — add, "ajouter une autre", back-dated entry, edit, delete,
      filters, camera photo (file removed with its entry), rubrique
      create/rename/merge/delete, triple tap = one entry, cascade delete —
      then everything removed again. His 30 rubriques and existing data
      were unchanged by the upgrade (compared table by table).

## Phase 3 — Ventes module
- [x] Sites de vente list (create/rename/delete a site). Deleting a site
      cascades after a confirmation stating its ventes, client credits and
      repayments (decision R3); deleting one sale with repayments cascades
      too, naming them (R6).
- [x] Site detail: daily sales list with running totals (mirrors "Total en
      dinars" column from the reference file). Show **"Total ventes"** first,
      then **"Total encaissé"** (cash collected, repayments included), then
      "Reste à crédit".
- [x] Add sale entry: montant (full value sold), optional credit portion +
      client name with suggestions, optional due date. Repayments are
      recorded against the linked credit from Phase 5 (R5); Phase 3 shows
      the credit read-only.
- [x] Confirm a credit-bearing sale correctly creates a linked row in
      `credits` (type='client') — hook test + checked in the phone's database.
- [x] On-device check (Galaxy A34, same dev client, Metro only): walkthrough
      on a "Test site" — cash sale, credit sale with due date, returning
      client via suggestion, "ajouter une autre", French errors, back-dated
      sale, edit to Comptant (its credit row removed), delete sale, keyboard,
      sites card, site cascade delete, database check 6/6. Every table
      compared before/after: his "Vigne" caisse, rubriques and everything
      else unchanged; only the check's diagnostic ping was added, plus the
      test client "Test Karim", which led to decision R7 (next item).
- [x] Clients left with no sale (a deleted test, a typo) are removed with
      their last sale (decision R7); migration 3 removed the walkthrough's
      "Test Karim" from the phone.

## Phase 4 — Approvisionnement module
- [x] Two-tab screen: "De notre société" / "Hors société", same list/detail
      UI, filtered by `source`, with each side's Total achats, Reste à payer
      and number of purchases.
- [x] Add/edit entry form: date, produit (with suggestions), quantité/unité
      (optional), valeur, num bon de livraison, fournisseur (with
      suggestions), mode de paiement (comptant/crédit) with due date if
      crédit, photo of the bon or facture, note. Crédit can be partial (an
      amount paid up front, the rest à crédit) — stored as
      `montant_credit_millimes`, comptant = 0.
- [x] Confirm a credit-bearing entry correctly creates a linked row in
      `credits` (type='fournisseur') — hook test + checked in the phone's
      database.
- [x] Deleting an approvisionnement whose credit has repayments cascades
      after a confirmation naming them (decision R6), and its photo file is
      removed after the commit.
- [x] A fournisseur left with no approvisionnement and no credit is removed
      with the last one (decision R7, as clients).
- [x] The ten small issues left from Phases 2–3: same "−" for negative
      soldes, edit screens say "n'existe plus" or show the read error
      instead of an empty form, tabs show no empty state under an error,
      rubrique dialogs guarded against double taps, a caisse filter on a
      deleted rubrique falls back to all rubriques, delete confirmations
      count repayments at delete time, the repaid-credit error no longer
      points to a missing screen, and leaving a form with unsaved changes
      asks first ("Quitter sans enregistrer ?").
- [x] On-device check (Galaxy A34, Metro only, no rebuild): purchases on
      both sides (credit with due date and camera photo, cash via
      suggestions), French errors, the leave prompt (Rester / Quitter, none
      on an untouched form), moving a purchase to the other side, deletes
      (photo file removed, supplier removed with its last purchase); fixes
      1, 3, 4 and 10 checked on the phone; database check 6/6. Every table
      compared before/after: unchanged except the check's diagnostic ping
      and a site "L0" someone created on the phone during a pause in the
      walkthrough (not test data; left alone).

## Phase 5 — Crédits unifiés
- [x] Schema for standalone credits (decision R2): `migrate.ts` has a
      per-migration "foreign keys off" option (`PRAGMA foreign_keys = OFF`
      before the transaction, `foreign_key_check` before commit), and
      migration 4 rebuilds `credits` with nullable `source_type`/`source_id`
      (both or neither) and a `motif` column. Tested on a database that
      already has credits with repayments (and a test shows the same rebuild
      fails with foreign keys on); migration 5 adds `parametres`.
- [x] Standalone credits: create/edit/delete a credit not tied to a vente
      or approvisionnement (On nous doit / Nous devons, name with
      suggestions, montant, motif, date, optional due date), repaid like any
      other credit. Deleting names its payments first; a person left with
      nothing is removed (R7).
- [x] List screen: all open/partial credits, both types, sorted by due date,
      overdue ones flagged in red; totals each way, a Tout / On nous doit /
      Nous devons switch and "Afficher les soldés" (R10).
- [x] Credit detail: history of partial payments, "enregistrer un paiement"
      action, payments correctable or deletable (R11), `statut` recomputed in
      the same transaction; "Voir la vente" / "Voir l'achat", and "Voir le
      crédit" from a sale or purchase on credit.
- [x] Local notification reminder N days before `date_echeance` at an
      adjustable hour (default 3 days, 08:00 — R8) via `expo-notifications`,
      set in Paramètres; a tapped reminder opens its credit. Database check
      now 8 checks (standalone credit, credits rebuild on repaid credits).
- [x] On-device check (Galaxy A34, dev client rebuilt for
      `expo-notifications`, installed in place): a standalone credit each
      way ("Test Karim" On nous doit, "Test Agil" Nous devons), French
      errors, a payment above the reste refused, a partial payment, its
      correction and deletion (credit reopened), full repayment with "Tout
      le reste" (Payé, reminder cancelled, shown only with "Afficher les
      soldés"), an overdue credit flagged in red in the list and the detail,
      the permission asked and allowed, a reminder that fired (1 jour avant
      at a chosen time: "Nous devons 500,000 DT à Test Agil — À payer avant
      le 28/09/2026 — demain.") and, tapped from the list, opened its
      credit; "Voir le crédit" from a credit sale on a "Test site", a
      payment there updating Total encaissé; cascading deletes confirmed
      first ("Les 2 paiements déjà reçus… seront aussi supprimés", site with
      its credit and repayment), test clients and suppliers removed (R7);
      database check 8/8. Every table compared before/after: unchanged
      except the check's two diagnostic pings, `parametres` holding the
      defaults (3 days, 08:00) and the AUTOINCREMENT counters. Found and
      fixed on the phone: the permission was never asked on Android 13+,
      the database check's rebuild got the already-migrated scratch
      database (7/8), switch labels wrapped left-aligned. Note: migrations
      4–5 had already reached the phone through a Metro left running from
      an earlier session, before the pre-walkthrough snapshot; his data
      matched Phase 4's end state (caisse "Vigne", site "L0", 30
      rubriques).

## Phase 6 — Scan de facture (OCR)
- [x] Entry point on the Approvisionnement add-entry form: a "Scanner une
      facture" card with "Scanner la facture" — a CamScanner-like document
      scanner reused from open source (ML Kit Document Scanner / VisionKit
      via `@dariyd/react-native-document-scanner`: page detection,
      straightening, crop, gallery import, several pages; R12) — plus
      "Depuis la galerie" (`expo-image-picker`) and "Fichier PDF"
      (`expo-document-picker`, first 3 pages rendered and read; R13).
- [x] Integrate `@react-native-ml-kit/text-recognition` (Latin model
      bundled, no internet), behind one wrapper; the four new native modules
      need **one dev-client rebuild**. *Returns text on a real device build:
      not yet confirmed* — see the on-device check below.
- [x] `utils/ocr/extractFields.ts` heuristics (date, montant, num bon de
      livraison, fournisseur candidate) per `ARCHITECTURE.md` → "OCR
      pipeline": label-driven, using ML Kit's boxes to pair a label with a
      value in another column; a known supplier wins; pure and Hermes-safe
      (`scripts/ocr_bench/hermes_check.sh` runs it on a Hermes VM: same
      results as Node; `npx expo export --platform android` bundles the app
      and compiles it to Hermes bytecode).
- [x] Review/confirm on the purchase form itself (R14): the document pinned
      above it (scroll, pinch-zoom full screen, fold away), "Lu sur la
      facture" under each read field, never overwriting what he typed,
      nothing saved before "Enregistrer"; the raw text stored in
      `ocr_raw_text`, shown folded with "Partager le texte". A screen test
      drives it end to end on real SQLite (natives faked). Database check:
      9 checks ("Lecture d'une facture type" added).
- [ ] Test against real invoice photos and tune. *Done so far:* the son's
      `reference/factures/` (10 English web invoices, 100 synthetic Indian
      PDF invoices with ground truth) — 100/100 on date, total and seller
      from the dataset's OCR text; the images through Tesseract as an ML Kit
      stand-in; and 4 typical Tunisian documents × clean / photographed
      (turned, keystoned, blurred, JPEG 35) / dim — 12/12 on all four
      fields. Tuning found: a stray integer under a total label, the gross
      total further right on its row, "Label: value" lines taken as the
      supplier, a supplier's name two lines under "Seller:", a year split by
      the OCR, "1 $" noise taken for money. *Still to do:* real Tunisian
      invoices scanned with ML Kit on the phone ("Partager le texte" → test
      fixtures in `app/src/utils/ocr/__fixtures__/telephone/`, ready since
      Phase 9).
- [ ] On-device check (Galaxy A34, dev client rebuilt for the scanner, ML
      Kit, PDF pages and document picker): scan with the camera, from the
      gallery and a PDF; review form pre-filled with the document visible;
      correct a wrong guess and save; saved row, document file and raw text
      checked in the phone's database; database check 9/9; every table
      compared before/after, test data removed. *Not done: this phase was
      built in a cloud session with no USB access to the phone* — the steps
      are in `docs/superpowers/plans/2026-09-28-phase6-scan.md`, Task 9. Phase 9
      (also in the cloud) folded it into one phone session with Phases 7–9:
      `docs/superpowers/plans/2026-09-28-phase9-polish.md`, Task 6, step B.

## Phase 7 — Statistiques
- [x] Charting library (decision R15): `react-native-gifted-charts` 1.4.78 on
      `react-native-svg` 15.15.4 + `expo-linear-gradient` ~57.0.2 (SDK 57's
      versions; `victory-native` rejected: Skia, Reanimated 4, Gesture
      Handler). Two native modules → **one dev-client rebuild**, shared with
      Phase 6's. The Statistiques screen loads when first opened
      (`getComponent`) and every chart sits behind an error boundary ("Graphique
      indisponible", numbers kept), so the old dev client still runs the app.
      `npx expo export --platform android` bundles and compiles to Hermes.
- [x] Per-caisse: Solde, Entrées, Dépenses (the caisse card's own `getCaisse`),
      dépenses by rubrique as ranked bars with amount and share (8 rows, then
      "Autres"; "Sans rubrique"), and a month chart of entrées / dépenses
      (empty months at 0, opens on the latest, the year under the first month,
      each January and the last) with a table of the months. A chart icon on a
      caisse opens its statistics.
- [x] Ventes: all sites, then each site's Total ventes, Total encaissé, Reste à
      crédit (`getSiteTotals`, the site screen's own) with a bar; ventes by
      month, all sites or one; "Qui nous doit le plus" — sale and standalone
      client credits added up per person, "En retard" when one is overdue.
- [x] Approvisionnement: both sides' Total achats and Reste à payer
      (`getSourceTotals`), "À qui nous devons", then by fournisseur, by produit
      (one product whatever its capitalisation) and by month, filtered Tout /
      De notre société / Hors société.
- [x] Accueil/Dashboard: each caisse's solde and **Total caisses** (the sum of
      the soldes — built as open question 1 describes, **still to confirm with
      the farmer**), Créances · on nous doit and Dettes · nous devons with how
      many are late, Total ventes / encaissé, Total achats; each card opens its
      module; quick add for an opération, a vente, an approvisionnement, a
      crédit (asks which caisse / site when there are several, creates the
      first one when there is none); Statistiques. No chart on the Accueil.
- [x] Checked in this session: `db/stats.ts` on a small farm worked out by
      hand (`test-utils/fermeDeTest.ts`) and cross-checked against the Caisses,
      Ventes, Appro. and Crédits screens' functions (debtors = Créances = "On
      nous doit", payables = Dettes = "Nous devons", months and breakdowns add
      up to the totals); every module's mutations refresh the statistics and
      the Accueil (hook tests); both screens on an empty and a populated
      database with the real chart library; an empty caisse and an empty site
      render without a chart; database check: 10 checks ("Statistiques d'une
      caisse et des crédits"). The views were also drawn in a browser
      (react-native-web) with the hand-computed data: fixed the chart opening
      on months with no year shown, month names wrapping in the tables, a
      site's encaissé / reste line breaking mid-amount.
- [ ] On-device check (Galaxy A34, dev client rebuilt for the chart modules —
      the same rebuild brings Phase 6's scanner, ML Kit, PDF and document
      picker): each view against the data already on the phone, numbers
      compared with SQL on a pulled copy of the database, an empty caisse and
      site, the Accueil against the module screens, a change reflected at
      once, quick add; database check 10/10; every table compared before /
      after, test data removed. *Not done: this phase was built in a cloud
      session with no USB access to the phone* — the steps are in
      `docs/superpowers/plans/2026-09-28-phase7-statistiques.md`, Task 7. Now
      step C of the single phone session (`2026-09-28-phase9-polish.md`,
      Task 6), its numbers printed by `scripts/device_check/device_check.sh stats`.

## Phase 8 — Backup / export / import
- [x] Full JSON backup export + share sheet: every table of the schema but
      the database check's log (the 11 of "Data model"), every column, rowid
      order, the AUTOINCREMENT counters and a contrôle (rows and millimes sums
      per table), in one transaction; `ferme-backup-YYYY-MM-DD.json` in
      `documentDirectory/sauvegardes/`, written under a temporary name and
      read back before it replaces the day's file, then the share sheet
      (`expo-sharing` ~57.0.22, native → **one dev-client rebuild, the same
      one Phases 6–7 wait for**, required only when sharing). Version marker: `format`, `versionFormat` 1,
      `versionSchema` 5, `versionApplication`, `plateforme`, `exporteLe`.
      Photos are not in it (R17, open question 16). Paramètres opens on a
      Sauvegarde card with the last export's date; 10 exports and 5
      pre-restore copies kept.
- [x] Restore from JSON backup — **wipe and replace only, no merge** (R16:
      rows have no identity shared between phones, and matching entries by
      content would drop or duplicate them — the Solde would be silently
      wrong; open question 17). The file is checked on a scratch database
      built by the app's own migrations at the backup's version (every
      constraint applies, read back value for value, then migrated up — an
      older backup is upgraded, a newer one refused); a preview compares it
      with the phone table by table; the red "Remplacer mes données par cette
      sauvegarde", a dialog naming what goes, an automatic
      `ferme-avant-restauration-…json` copy, one transaction compared on
      read-back (any failure: "Rien n'a été modifié"), then back to the
      Accueil with every screen refreshed. Works from a fresh install (the
      phone-to-phone / iPhone path): the backup's rubriques replace the
      defaults. Backups kept on the phone can be restored or sent again. A
      restored entry whose photo is not on the phone says "Photo absente de
      ce téléphone".
- [x] Excel export per caisse (R18): all caisses in one workbook (one sheet
      each, like `caisse 2025 - 2026.xlsx`) or one caisse alone, in his
      layout — title B3, period E5, description C6, grey header row 7,
      columns B–I as his `Caisse` sheet (Date, Désignation, Rubrique,
      Apporteur, Entrée, Dépenses, Solde, Note), Times New Roman,
      `#,##0.000`, a Total row and his "Répartition des dépenses". Solde =
      his formula chain `=F9-G9+H8` *with* the app's running solde stored as
      its value (live in Excel, right in viewers that do not calculate).
      Répartition by `SUMPRODUCT(EXACT(…))`, not `SUMIFS` (which would count
      "Électricité" and "électricité" together and read `*` as a wildcard).
      Writer: `utils/xlsx.ts` on `fflate` (SheetJS cannot style, exceljs needs
      Node polyfills).
- [x] Checked in this session: `db/backup.ts` on the hand-computed farm
      (`fermeDeTest.ts`) — round trip into a fresh and into the same
      database, every table and `sqlite_sequence` identical, next ids after
      the backup's counters, soldes / site totals / credit totals unchanged;
      every refusal case of the spec (not a backup, newer format or schema,
      rows not matching their contrôle, a missing or unknown table or column,
      an amount as text or with a fraction of a millime, a dangling
      reference, a duplicate name, a statut contradicting its amounts)
      refused with every table of the target unchanged; a v2 backup upgraded by migrations 3–5 on the way in; a
      failure half-way rolled back; 2 500 rows. The Excel sheets cell by cell
      against `listTransactions`, `getCaisse` and the statistics breakdown;
      **LibreOffice Calc recomputed the test farm's workbook (4 sheets, 39
      formulas, awkward rubrique names included) with its stored values
      removed: identical to the app's numbers** — and the same check with
      `SUMIFS` shows both faults; openpyxl reads it; rendered next to the
      reference sheet (same look). Backup JSON and workbook bytes identical
      under a Hermes VM and Node (`scripts/export_check/`). Screens on real
      SQLite (export, Excel choice, preview, cancel = nothing changed,
      confirm = copy then replace then Accueil, bad file refused) and drawn
      in a browser at 360 dp (fixed the preview's number columns). Database
      check: 12 checks ("Export Excel d'une caisse", "Sauvegarde puis
      restauration"). `npx expo export --platform android` bundles and
      compiles to Hermes (fflate's browser build, no Node module).
- [ ] On-device check (Galaxy A34, dev client rebuilt — the same rebuild
      brings Phases 6–7's modules): database check 12/12 before and after;
      export, share to Drive, compare the JSON with SQL on a pulled copy of
      the database; restore into the same database (nothing moves); restore
      into a fresh install **on an emulator, never by clearing his phone**,
      every table and counter compared; the Excel file opened on a computer
      and on the phone (layout, running Solde, a changed cell recomputes);
      every table compared before / after. *Not done: this phase was built
      in a cloud session with no USB access to the phone* — the steps are in
      `docs/superpowers/plans/2026-09-28-phase8-sauvegarde.md`, Task 7. Now
      step D of the single phone session (`2026-09-28-phase9-polish.md`,
      Task 6), compared by `device_check.sh backup`, `compare` and `excel`.
- ~~Legacy importer for the two files in `reference/`~~ — dropped
  (decision R2): the farmer restarts fresh each season, nothing to import.

## Phase 9 — Polish
- [x] Empty states for every list (no caisses yet, no ventes yet, etc.) with
      a clear call to action — the farmer is not a technical user. Most
      lists already had one; the gaps: Rubriques showed "Aucune rubrique" when
      the list failed to load (now the error, as every other list since
      Phase 4) and gave no next step; "Fusionner avec une autre rubrique…"
      opened an empty sheet with one rubrique left; a caisse filter matching
      nothing and the filtered Crédits list now say which switch brings the
      rest back; Statistiques with no caisse / site offers "Créer une caisse"
      / "Créer un site". Screen tests on real SQLite.
- [x] French copy review — make sure every label matches his vocabulary
      (see `CLAUDE.md` glossary), not a literal translation of generic
      English app copy. About 750 strings read from the source against the
      glossary; the seeded rubriques keep his spellings. Fixed "Tapez un
      site" (typing, not touching → "Touchez"), "Ajoutez une autre dette" on
      a list of both sides, "vérification(s) enregistrée(s)"; the backup
      refusals and the Excel file's author say "Firemti". Note: Android's own
      dialogs (the calendar, the camera permission, OK/Cancel of
      confirmations) follow the phone's system language, which was English
      on the A34 in Phase 2.
- [x] App icon + app name for the home screen: "Firemti" (name and slug;
      `android.package`, the scheme, the database file and the backup format
      keep the old name, so his data and backups stay valid). The rename
      commit had truncated `app.json` (invalid JSON: prebuild, the rebuild
      and Jest all failed) and this file (Phases 6–9 lost): both repaired.
      Its icon reached past Android's safe zone (0.332 of the canvas against
      0.306; a round mask cut the wallet tile and the phone's corner), its
      monochrome / notification icon was a blob and the launch screen was
      Expo's placeholder: `scripts/icon/make_icons.py` rebuilds them (0.29,
      rendered under circle, squircle, rounded-square and teardrop masks),
      `expo-splash-screen` ~57.0.9 shows the logo. `expo prebuild` generates
      `app_name` Firemti, the adaptive icon with its monochrome layer, the
      notification icon and the Android 12 splash; `npx expo export
      --platform android` compiles to Hermes. *On the phone: not yet seen*
      (next item).
- [ ] Full pass on a real Samsung device via the custom dev client,
      including the OCR flow end to end. *Not done: this session ran in the
      cloud with no USB access to the phone, no hardware-accelerated
      emulator, and `dl.google.com` blocked (no Android SDK, so not even a
      Gradle build of the APK).* The one phone session that closes Phases
      6, 7, 8 and 9 together — one rebuild (`npm run prebuild -- --clean`
      first: `expo run:android` does not regenerate an existing `android/`,
      so the name, icons and Phase 6's blocked permissions would not reach
      the APK) — is written step by step in
      `docs/superpowers/plans/2026-09-28-phase9-polish.md`, Task 6.
      `scripts/device_check/device_check.sh` does the computer's half:
      signing key checked before installing (a mismatch could only be
      "fixed" by uninstalling, which deletes his data), database snapshots
      with their `-wal`, table-by-table comparison, every Accueil /
      Statistiques number by the app's functions and by separate SQL, the
      backup file against the database and restored into a fresh and the
      same database, the Excel file's every Solde and LibreOffice's
      recalculation; `selftest.sh` proves each check on a stand-in phone
      (passes on it, fails on a spoiled copy). Real invoices' ML Kit text
      goes into `app/src/utils/ocr/__fixtures__/telephone/` as regression
      cases.
- [ ] Confirm the backup/restore flow actually round-trips real data before
      calling this done — this is the safety net for the whole "local only,
      no cloud" decision. *Checked in the cloud, not on the phone:* the
      device check's `backup` command on the hand-computed farm left in WAL
      mode — the JSON equal to the database row for row, then restored the
      way the phone does into a fresh install and into the same database,
      every table and counter equal; a changed row is caught. On the phone:
      Task 6, step D.

## Phase 10 — Import Excel, achats payés par une caisse, widgets (2026-09-29)

Asked by the son after Phase 9: import the old caisse workbook, three
home-screen widgets for quick entry, and a purchase de notre société paid
from a caisse — without his data ever being lost by an update.

- [x] Updates keep his data (R22): version 1.1.0 / versionCode 2, same
      package and signing key; a full backup is written before a migration
      runs on his database (`ferme-avant-mise-a-jour-v5-….json`).
- [x] Migration 6 (only ADD COLUMN): `approvisionnements.caisse_id`,
      `transactions.approvisionnement_id`; upgrading a version 5 database
      tested row for row.
- [x] A purchase de notre société paid from a caisse writes its full value as
      a dépense there, kept in step with the purchase (R20); "Payé depuis la
      caisse" on the purchase form, "· achat" in the caisse.
- [x] Importer depuis Excel (R19): reader, sheet interpretation, one-
      transaction write with duplicate skipping, preview screen checked
      against Excel's own solde; tested on `reference/caisse 2025 - 2026.xlsx`
      (161 / 374 / 63 / 47 operations, every solde equal to Excel's).
- [x] Three widgets "+ Caisse", "+ Vente", "+ Achat" and their quick-add
      screens (R21).
- [ ] On-device check on the Galaxy A34: the update installed over 1.1.0's
      predecessor with his data kept (snapshot compared), the three widgets
      added to the home screen and each used end to end, the import of his
      workbook previewed (and, with the son's OK, imported), a purchase paid
      from a caisse.

## Phase 11 — Stock et Employés (2026-10-16)

Asked by the son: an employees-and-salaries module like the attendance-manager
app he sent (`مدير الحضور`), an inventory section, and the import of his
`stock_organise.xlsx` from its Mouvements sheet (its Stock actuel sheet is wrong).

- [x] Read the APK with REA: Flutter app, no `lib/` in the split APK, so its
      screens are not recoverable (R24); the Excel's two sheets and their
      formulas read with openpyxl (R23).
- [x] Migration 7 (only CREATE TABLE): `produits`, `sites_stock`,
      `mouvements_stock`, `employes`, `pointages`, `versements_employe`;
      version 1.2.0 / versionCode 3; upgrading a version 6 database tested
      row for row; the backup carries the new tables (round trip tested).
- [x] Stock: products with stock per site, movements (entrée / sortie, edit,
      delete), search, negative stock flagged; `stockAttendu.json` check of
      all 97 products of his workbook against a separate computation.
- [x] Importer le stock depuis Excel: preview, rows not guessed are listed,
      copy of his data first, no double import of the same movement.
- [x] Employés: day rate kept per pointage, daily pointage in one tap per
      employee, "Tout le monde est venu", month view, salary and avance
      payments, reste à payer.
- [x] A payment to an employee can be paid from a caisse (R25, the son's
      request): migration 8 (only ADD COLUMN), the dépense "Salaire — Ali" in
      rubrique Manœuvre kept in step with the payment (edit, move, delete, the
      employee's rename and deletion), opened from the caisse through the
      payment; upgrading a version 7 database and the backup round trip tested.
- [x] Two more widgets, "+ Stock" and "+ Pointage" (R26, the son's request):
      the quick stock screen (product found by search or among the last moved,
      quantity in its unit, last site remembered), the day's attendance opened
      from the widget with a "Terminé" button, their faces and previews,
      listed in Paramètres → Widgets. Tested like the first three.
- [ ] On-device check on the Galaxy A34: the update installed over 1.1.0 with
      his data kept (rebuild with `npm run prebuild -- --clean` first: the two
      new widgets are in the manifest), the stock workbook imported from the
      phone's files, a day of pointage, a payment paid from a caisse, the five
      widgets added and used. (This session had no phone.)

## Phase 12 — Formulaires compacts, achats à crédit, caisse globale, Accueil, widget chiffres (2026-10-30)

Asked by the son, away from the phone: tested on BlueStacks instead.

- [x] 12.1 Compact inputs in every add form: a field is about 44–48 dp, not 58–84,
      so a typical form (a caisse opération) shows its main fields without
      scrolling on a 360×800 dp screen. Applies to the normal forms and to the
      widget quick-add screens (`features/rapide`).
- [x] 12.2 The normal add forms work like the widget ones (one-tap choices,
      Aujourd'hui / Hier / Autre date, "Enregistrer et en ajouter une autre") and
      type-ahead: a reusable autocomplete field (diacritics/case-insensitive,
      matched part highlighted, recent first, "Créer « … »" row) used for the
      stock product search, désignation, fournisseur, produit, client, personne.
- [x] 12.3 Achats are no longer linked to caisses and are always à crédit (R27):
      migration 10 detaches existing ones (their dépenses stay in the caisses as
      ordinary dépenses), the purchase forms lose "Payé depuis la caisse" and the
      payment mode, fournisseur required, repaid from Crédits.
- [x] 12.4 Only the global caisse takes entrées (R28): a project caisse accepts
      dépenses only (data layer refuses, forms hide the entrée choice); the
      history stays editable; without any global caisse entrées stay allowed.
- [x] 12.5 A home-screen widget showing a few figures (Total caisses, On nous doit,
      Nous devons, dépenses du mois), read from the database, refreshed by the
      app after each change.
- [x] 12.6 Accueil restyled by an Opus 5.5 agent with `impeccable`,
      `emil-design-eng` and `ui-ux-pro-max`: what he needs to see and do first.
- [ ] 12.7 Release 1.3.0 / versionCode 7: typecheck + tests green, rebuilt
      (`prebuild --clean`), installed on BlueStacks and walked through.
      *Done:* tsc clean, 91 suites / 992 tests green, `Firemti-1.3.0-release.apk`
      built (arm64 only, 56 MB, signed with the same debug key as the installed
      app, widget in the manifest). *Not done:* never installed or walked
      through (BlueStacks was closed; the phone was running a debug build).
      Build notes: `expo prebuild --clean` fails with EBUSY when the shell's
      working directory is inside `android/`, and building two ABIs at once ran
      the C++ compiler out of memory with WSL + BlueStacks open: build
      `-PreactNativeArchitectures=arm64-v8a`.
- [ ] 12.8 On-device check on the Galaxy A34 (this session had no phone): update
      installed over 1.2.2 with his data kept, the new widget added, an achat, a
      dépense in a project caisse, an entrée in the global caisse.
- [x] 12.9 Several global caisses (R32): migration 11 (`groupe_id`, unique index
      dropped, existing caisses attached to the existing global caisse), the
      caisse form chooses the global caisse / lists the caisses attached to a
      global one, one bilan per global caisse. Release 1.5.0 / versionCode 9.
- [x] 12.10 A total for each global caisse (R33), Caisses tab and Accueil; review
      of R32 fixed (empty member list, rename detaching a caisse, non-atomic create)
      with regression tests; typecheck clean, 94 suites / 1031 tests green.
- [x] 12.11 Repository organized: LF line endings, build output ignored (APKs are
      GitHub Release assets, never committed), `main` / `dev` / `feature/*`
      branches, tags `v1.1.0` and `v1.5.0`, the rules in `docs/WORKFLOW.md`.
      The 1.5.0 APK built before 12.10 does not contain its fixes: release 1.5.1 /
      `versionCode` 10 is the build that does (same signing key, installs over 1.5.0).
