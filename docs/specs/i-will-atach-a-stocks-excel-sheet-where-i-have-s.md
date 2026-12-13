# Spec: Inventaire (stock) + import Excel, then Employés

## Goals
- Add an **Inventaire** module to track the farm's stock (seed, fuel, parts, materials) with a computed quantity per item.
- Import the user's current stock from the attached stocks Excel workbook, reading its **movements** sheet.
- Reuse the existing Approvisionnement flow so purchases feed stock without double entry.
- Follow with a second feature, **employés and salaires**, copied in concept from another app.

## Scope
- **Item**: name, unit, category, low-stock threshold, optional unit cost. No stored quantity.
- **Mouvement**: entrée (in) or sortie (out, i.e. use), with item, quantity, date and note. Quantity per item = Σ entrées − Σ sorties.
- **Approvisionnement link**: an appro entry can create an entrée. Sorties are recorded separately.
- **Low-stock alert**: items under their threshold are flagged on the list and on Accueil.
- **Import**: Paramètres → "Importer le stock depuis Excel". Reads the movements sheet only.
- **Backup**: inventory and employees go into the JSON backup/restore and the Excel export.
- **Phase 2 (own APK)**: employés and salaires. The exact feature set is rebuilt from the reference app (see Decisions).

## Decisions
- **Movements only, stock computed.** The workbook's "stock" sheet is wrong and is ignored. The import never reads it.
- **Import UX.** Pick file → preview screen with a column-mapping check → user confirms → write. Nothing is saved before confirmation, matching the OCR and caisse-import behaviour (R19).
- **Import check.** Show computed quantity per item in the preview so the user can compare it to what they know is on the shelf.
- **Categories.** User-extensible, like rubriques. They are not a hardcoded enum.
- **Reference app (q5, q6).** Use the reverse-engineer-anything skill (REA) on the app to learn its features and concepts. Rebuild them in this app's French UI on local SQLite. Do not copy code, assets or branding.
- **Migrations.** Additive only. A pre-migration backup is written before it runs on the user's database (R22).
- **Delivery.** Phase 1 is inventory plus Excel import, shipped as one APK. Phase 2 is employés and salaires, shipped as a second APK. Each APK has a higher `versionCode` and the same signing key.
- **Architecture.** New repositories sit between the screens and SQLite, so screens contain no raw SQL. UI strings are in French. The code stays platform-agnostic.

## Non-goals
- No stored stock column and no editing of "current stock" directly. Corrections are made as adjustment movements.
- No import of the "stock" sheet and no import of the ventes workbook.
- No cloud sync, accounts or backend.
- No barcode scanning, multi-warehouse support or stock valuation reports in phase 1.
- No copying of the reference app's code, assets or branding.
- Employés and salaires work does not start until phase 1 is shipped.

## Acceptance
- The user can create an item, record an entrée and a sortie, and see the computed quantity update.
- An approvisionnement entry can add an entrée to stock. Deleting or editing it keeps stock consistent.
- Importing the user's workbook shows a preview. A wrong column mapping is visible and fixable before confirm. After confirm, the computed quantities match the user's real stock.
- A malformed or empty file shows a clear French error and writes nothing.
- Re-importing the same file does not duplicate movements (or warns before it would).
- An item below its threshold is flagged.
- Backup then restore on a clean install reproduces all items and movements. The Excel export contains the inventory.
- Installing the new APK over the old one keeps all existing caisses, ventes and crédits data.
- TypeScript strict passes. The app was tested on a real Android device or emulator.

## Risks
- **Workbook layout is unknown.** The attached sheet has not been inspected yet. Read it with openpyxl before building the importer, and document any assumptions in `ARCHITECTURE.md` → Open questions.
- **Messy data.** Free-text names with typos or case differences can create duplicate items. The preview needs to show and merge likely duplicates, and the unit must be consistent per item.
- **Duplicate import.** The file has no stable movement IDs, so a repeat import may double the stock. A hash of the row or a date range check is needed.
- **Appro link edge cases.** An appro entry with a partial credit or a later edit must not leave orphan or double movements.
- **Reference app is unknown.** The app has not been named or supplied. REA needs the APK or a running install, and a vague feature list could inflate phase 2.
- **Migration on live data.** A bad migration would hit the farmer's real database. The pre-migration backup and additive-only rule are the mitigation.
- **Negative stock.** Sorties can exceed entrées when the history is incomplete. Show it clearly rather than block it.
