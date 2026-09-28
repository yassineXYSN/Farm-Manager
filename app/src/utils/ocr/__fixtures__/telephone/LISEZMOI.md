# Real invoices read by ML Kit on the phone

Each real Tunisian invoice scanned during an on-device walkthrough becomes a
regression case here (TASKS.md, Phase 6 "Test against real invoice photos"):

1. On the phone, open the saved purchase → "Texte lu sur la facture" →
   "Partager le texte" → send it to the computer.
2. Save it here as `<name>.txt` (UTF-8, as received: pages separated by a
   blank line), e.g. `facture-station-agil-1.txt`. Nothing personal beyond
   what the invoice itself prints (it goes into the repository).
3. Add what the invoice really says to `attendus.json`:
   `"facture-station-agil-1": { "today": "2026-10-02", "date": "2026-09-30",
   "montant": 1200500, "bl": "4471", "fournisseur": "STATION AGIL" }` —
   `montant` in millimes, `bl` null when none is printed; `today` = the day
   it was scanned (dates are only accepted up to 2 years back).
4. `npx jest src/utils/ocr` shows which fields the rules miss: tune
   `extractFields.ts` until they pass, without breaking the other benches.

The phone reads with the text's boxes (`documentFromMlKit`); the shared text
has none, so it is re-read by `documentFromText`, as "Texte lu sur la
facture" is when the purchase is reopened. A field found on the phone but
missed here is a label and its value printed in two columns: note it in the
case's `attendus.json` entry as `null` rather than tuning for it.
