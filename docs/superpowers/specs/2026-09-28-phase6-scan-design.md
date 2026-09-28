# Phase 6 — Scan de facture (OCR): design

Decisions approved by the son on 2026-09-28 (camera, review screen, PDFs —
his answers are quoted in "Decisions"). Source requirements: `TASKS.md` →
Phase 6, `ARCHITECTURE.md` → "OCR pipeline", `CLAUDE.md` (on-device OCR only,
never auto-save a scan). Follows the Phase 2–5 designs for navigation, shared
components, query invalidation and testing.

## Goal

The farmer photographs (or picks) an invoice or a bon de livraison from the
"Nouvel approvisionnement" form. The phone finds the page, straightens it,
reads its text on the device, and pre-fills the date, the valeur, the n° de
bon de livraison and the fournisseur. He checks every field against the photo
shown on the same screen, corrects what is wrong, completes the rest (produit,
comptant / à crédit) and only then taps "Enregistrer". The document and the
raw text read from it are kept with the purchase.

Success = on the Galaxy A34: a real invoice scanned with the camera, one taken
from the gallery and one PDF each land on a pre-filled form with the document
visible; a wrong guess corrected and saved; the saved purchase holds the right
fields, its document and its raw text; the database check green; every table
that existed before unchanged except the walkthrough's own (removed) test
data.

## Decisions (all approved)

| Topic | Decision |
|---|---|
| Capture | **A CamScanner-like document scanner, reused from open source** (the son: "a custom one that auto detects pages and help scan them like cam scanner … search for public repos … and try to copy them"). `@dariyd/react-native-document-scanner` (MIT) wraps **Google ML Kit Document Scanner** on Android and **Apple VisionKit** on iOS: automatic page detection and capture, perspective correction, crop / rotate, filters, stain and finger removal, several pages, import from the gallery inside the scanner. Compared: `react-native-document-scanner-plugin` (same ML Kit / VisionKit engines, but no gallery import, one output format), Infinite Red's `react-native-mlkit-document-scanner` (Android only), a hand-made `expo-camera` + OpenCV edge detector (weeks of native work to reach what Google ships). |
| Scanner delivery | The ML Kit scanner is part of **Google Play services**: nothing added to the APK, processing on the phone, **a one-time download of the scanner by Play services on first use** (then fully offline). If it cannot start (no Play services, first use without internet), the app says so and offers the gallery path. Logged as an open question. |
| Gallery | "Depuis la galerie" (`expo-image-picker`, as in Phase 2; not "Galerie", which the photo field already uses to attach without reading) stays offered next to the scanner: the fallback, and the photos already on the phone. No page detection on this path — the photo is read as is. |
| PDF | **Supported** (the son: "the app should also support uploading pdfs"). "Fichier PDF" (`expo-document-picker`) → its **first 3 pages** rendered to images at 2 000 px wide (`react-native-pdf-to-image`: Android `PdfRenderer`, iOS PDFKit) → the same text recognition. PDFs over 15 Mo are refused (memory). The PDF itself is kept as the purchase's document. |
| Text recognition | `@react-native-ml-kit/text-recognition` (ML Kit Text Recognition v2, Latin model **bundled** in the APK: no download, no internet, no cost per scan). |
| Review | **The same purchase form** (the son's choice): the document is pinned above the form (tap = full screen with zoom, "Masquer" to fold it), a banner asks him to check every field, and each field filled by the scan shows **"Lu sur la facture"** until he changes it. Nothing is written until "Enregistrer". |
| Never overwrite | A scan fills a field only if it still holds what the form started with, or what the previous scan put there. What he typed is never replaced; a second scan (a sharper photo) replaces the first scan's guesses. |
| What is stored | `approvisionnements.photo_uri` = the document (a JPEG for a one-page scan or a photo; a PDF for a multi-page scan or a picked PDF), copied into the app's folder on save and deleted with the purchase, as in Phases 2–4. `ocr_raw_text` = the plain text read, pages separated by a blank line. **No schema change** — both columns exist since Phase 1. |
| Montant (valeur) | The amount he pays: **"Net à payer"** first, then **"Total TTC"**, then "Total" / "Montant" (English too: "Total to pay", "Grand total", "Amount due", "Total"); a line with HT, TVA, timbre, remise, FODEC, P.U., sous-total, balance or a quantity is never the total; several amounts on a total line → the largest. Fallback: the largest amount written with decimals (millimes or centimes) or with DT / TND / € / $. |
| N° bon de livraison | The token after "BL", "B.L", "Bon de livraison" (+ N°, No, Num, ":"), with at least one digit. A bare "N°" counts **only on a bon de livraison**: on a facture it is the invoice number (deviation from `ARCHITECTURE.md`, which lists "N°" alone; noted there). |
| Fournisseur | A supplier **already in the app** whose name appears on the document wins (so the purchase joins his existing supplier). Otherwise the letterhead: the largest text near the top of page 1, skipping addresses, phones, matricule fiscal, RIB, "Facture", "Client" and the client block. Always a suggestion. |
| Date | The first date labelled "Date", "Le", "Facture du", "Tunis le"…, never one labelled échéance / validité; otherwise the first plausible date. Formats: `dd/mm/yyyy`, `dd-mm-yyyy`, `dd.mm.yyyy`, two-digit years, `yyyy-mm-dd`, French month names ("12 sept. 2026"). Plausible = within 2 years back, at most 1 day ahead of the phone's clock. |
| Texte lu | A folded section **"Texte lu sur la facture"** in the form (new and edit) shows the raw text, selectable, with **"Partager le texte"** (React Native's share sheet): he can copy a number, and the son can send real ML Kit output to tune the heuristics. |
| Where | On a **new** purchase only ("Nouvel approvisionnement"). Scanning into a caisse opération is later work (`ARCHITECTURE.md` mentions it as optional). |
| Native modules | Four new ones (scanner, text recognition, PDF pages, document picker) → **one dev-client rebuild** for this phase. The scanner library declares location permissions for a feature we do not use: removed with `android.blockedPermissions` in `app.json`. |

## Field extraction — `src/utils/ocr/`

Pure TypeScript, no React, no native import, so it runs in Jest and on the
phone's Hermes alike (no `\p{…}` classes, no lookbehind, no
`String.normalize`: accents are folded with an explicit table).

- `types.ts` — `OcrLine { text; frame?: { top; left; width; height }; block;
  page }`, `OcrDocument { lines; text }`, `ChampLu<T> { value: T; line: string }`,
  `ChampsLus { date?; montantMillimes?; numBonLivraison?; fournisseur? }`.
- `normalize.ts` — `fold(text)`: upper case, accents folded, `’` → `'`,
  spaces collapsed; `fixDigits(token)`: O/o → 0, l/I/| → 1 inside a number.
- `document.ts` — `documentFromMlKit(pages)` (blocks → lines in reading order,
  keeping frames) and `documentFromText(raw)` (re-parsing a stored
  `ocr_raw_text`, no frames).
- `montants.ts` — `readMontant(token) → millimes | null` for Tunisian writing:
  "1 250,000", "1.250,000", "1,250.000", "1250.000", "12.500" (= 12,5 DT, as
  `utils/currency.ts`), "1.250.000" (= 1 250 DT), "12,50", "1250 DT";
  `montantsDansLigne(line)`.
- `dates.ts` — `datesDansLigne(line, today) → iso[]`.
- `extractFields.ts` — `extractFields(doc, { today, fournisseursConnus })
  → ChampsLus`, each with the line it came from (for the review screen and the
  tests).

A label and its value are often two ML Kit blocks side by side: with frames,
the value is looked for on the label's row (vertical overlap, to its right);
without frames (re-parsing plain text), on the same line then the next one.

## Scan pipeline — `src/features/scan/`

Each native module is imported by exactly one file, so the rest is tested in
Jest with those files mocked (as `features/credits/notifications.ts`):

- `scanner.ts` — `scannerDocument()` → `{ statut: 'ok', pages: Page[], pdfUri? }
  | { statut: 'annule' } | { statut: 'indisponible', message }`. Options:
  quality 0.8, pages capped at 2 400 px, up to 5 pages, gallery import allowed,
  mode "full", PDF of the pages when there are several (Android).
- `texte.ts` — `lireTexte(imageUri)` → ML Kit blocks (with frames).
- `utils/pdf.ts` (in `utils/`, as `utils/photos.ts`, so the shared photo field can render a saved PDF) — `choisirPdf()`, `pagesDuPdf(uri, maxPages)` → image URIs.
- `lecture.ts` — pure orchestration: `lireDocument(source, deps)` → pick /
  scan → OCR each page (max 3) → `OcrDocument` → `extractFields` →
  `ScanResultat { documentUri, apercus, texte, champs }`; cancelled → null;
  errors in French ("Aucun texte lu sur ce document…", "Le scanner n'est pas
  disponible sur ce téléphone…", "Ce PDF est trop lourd (plus de 15 Mo).").
- `applyScan.ts` — pure: `appliquerScan(form, baseline, previous, champs)` →
  `{ form, lus }` (the never-overwrite rule), `champsLusVisibles(form, lus)`.

## Screens

All text in French, same theme and components.

1. **ApproForm (new)** — above the form, a card **"Scanner une facture"**:
   "Le téléphone lit la date, la valeur, le n° de bon et le fournisseur. Vous
   vérifiez avant d'enregistrer." `BigButton` "Scanner" (document-scanner icon)
   + chips "Depuis la galerie", "Fichier PDF". While reading: "Lecture de la facture…".
   After a scan the card becomes the **document panel**, pinned above the
   scrolling form: the page (tap = viewer), "Page 1 / 2" when several,
   "Masquer" / "Afficher la facture", "Scanner une autre". Banner: "Vérifiez
   chaque champ avec la facture : la lecture automatique peut se tromper."
   Under each filled field, "Lu sur la facture" (small, muted, eye icon) while
   the value is unchanged. An empty guess leaves the field as it was, and the
   banner lists what could not be read ("Non trouvé : n° de bon de
   livraison."). Errors appear in the card; the document stays attached
   when reading fails.
2. **Photo field (shared)** — shows a PDF document as a tile (PDF icon,
   "Document PDF", tap = viewer with its pages rendered); photos unchanged.
3. **Document viewer (shared)** — full screen, pinch to zoom, drag, double
   tap to zoom in / out, page chips for several pages, "Fermer".
4. **"Texte lu sur la facture"** (folded, in ApproForm when the purchase has
   raw text) — the text, selectable; "Partager le texte".
5. **Paramètres → Vérifier la base de données** — one more check, "Lecture
   d'une facture type": `extractFields` on a built-in sample, proving the
   heuristics give the same result on the phone's JavaScript engine as in
   Jest.

## Testing

- **Extraction (TDD):** every rule above on realistic Tunisian documents
  written as ML Kit would return them: a facture with HT / TVA / timbre /
  TTC / net à payer, a thermal fuel receipt, a bon de livraison from a
  carnet, a facture referencing a BL, a two-column layout (label and value in
  separate blocks), OCR noise (O for 0, split amounts, skew leaving values on
  the next line), phone / RIB / matricule fiscal never taken as an amount,
  échéance never taken as the date, the client block never taken as the
  supplier, a known supplier found in the text.
- **Merge rule (TDD):** fills empty and untouched fields, never what he typed,
  replaces a previous scan's untouched guesses, "Lu sur la facture" disappears
  once edited.
- **Pipeline (mocked natives):** scanner → OCR per page → fields; cancelled;
  scanner unavailable; no text; PDF pages capped at 3; PDF too big; a
  multi-page scan keeps its PDF as the document.
- **Hooks (real SQLite):** saving a scanned purchase stores the document and
  the raw text; editing it keeps both.
- **Reference data** (`reference/factures/`, added by the son on 2026-09-28):
  10 invoice images (English web templates, US / European formats) and a
  Kaggle batch of 100 synthetic Indian invoices (PDF + ground-truth JSON +
  OCR text). Neither is Tunisian or French, so they test the generic rules
  (English labels "Total", "Grand total", "Invoice date", month names, `$ €
  INR`, "1,844,673.60"); the French / Tunisian rules are tested on hand-written
  fixtures. The CSV's OCR text is a regression bench (date and total accuracy
  asserted); the images go through Tesseract (a stand-in for ML Kit, which only
  runs on the phone) to get lines with frames. The notebook there sends the
  invoice to a cloud LLM (Gemini via OpenRouter), which the locked on-device
  decision rules out; only its field list was compared with ours.
- **Real Tunisian invoices:** scanned during the walkthrough; their ML Kit
  text ("Partager le texte") becomes test fixtures.
- **Device:** walkthrough on the A34 (see the plan), database snapshot
  before, table-by-table comparison after, test data removed.

## Out of scope

Scanning into a caisse opération; reading the produit, quantité or due date;
PDF text extracted without OCR; several documents per purchase (a multi-page
scan is one PDF); cloud OCR of any kind (locked decision).
