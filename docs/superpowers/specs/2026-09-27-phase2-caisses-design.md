# Phase 2 — Caisses module: design

Approved by the son on 2026-09-27. Source requirements: `TASKS.md` → Phase 2,
`ARCHITECTURE.md` (data model, screens map, resolved decisions R3/R4).

## Goal

The farmer can keep his caisses on the phone instead of in Excel: create a
caisse, add/edit/delete entries, see the running solde on every row, filter
by rubrique and date, attach a photo of a receipt, and tidy his rubriques
himself (rename, merge, delete).

Success = the whole flow works on the Galaxy A34 through the dev client,
every screen shows fresh numbers right after any change, and no data is lost
by a delete he did not confirm.

## Decisions (all approved)

| Topic | Decision |
|---|---|
| Navigation | Detail and form screens are pushed on the **root stack** above the tabs (not per-tab nested stacks). Tab bar hidden on those screens. |
| Entry order | **Newest first** in the caisse detail, current solde in a header card. Each row still shows the solde right after that entry. Repositories keep returning ascending (Excel) order; the screen reverses. |
| Deleting a caisse | Cascades (R3) after a confirmation that states the number of opérations. |
| Deleting a used rubrique | Allowed after a confirmation that states the usage count; its entries become **"sans rubrique"** (never deleted: a rubrique is a label, not a container). |
| Merging rubriques | Moves every entry of rubrique A to B, deletes A. If one is entrée-only and the other dépense-only, B becomes two-way (`les_deux`). |
| Photos | Picked with `expo-image-picker` (camera or gallery, quality 0.6), **copied into the app's documents folder only on save**. Files are deleted only **after** the DB commit, so a failure can orphan a file but never lose the photo of a surviving entry. |

## Screens

All UI text in French, using the existing theme (large text, 52 dp touch
targets). Every mutation shows a `DomainError` message as-is; any other
error shows a generic message plus the technical detail.

1. **Caisses (tab)** — one card per caisse: nom, solde (red when negative),
   nombre d'opérations. "Nouvelle caisse" button. Empty state: "Créez votre
   première caisse (par ex. Céréales, Vignes)". Tap a card → CaisseDetail.
2. **CaisseDetail** — header card: solde actuel. Filter bar: rubrique
   (any rubrique used in or available to this caisse, plus "Sans
   rubrique") and a Du / Au date range, with "Effacer". While a filter is
   active, a line shows the filtered totals (entrées / dépenses). List
   newest first; row = date, désignation, rubrique, amount (dépense red
   "−", entrée green "+"), solde after the entry, camera icon if a photo.
   Pull-to-refresh. "+ Opération" button. Header pencil → CaisseForm (edit).
   Tap a row → TransactionForm (edit). Empty state when the caisse (or the
   filter) has no entries.
3. **CaisseForm** (create / edit) — nom, description. Edit mode has a red
   "Supprimer la caisse" button → confirmation "Supprimer « X » et ses N
   opérations ? Cette action est définitive." → cascade delete, back to the
   list.
4. **TransactionForm** (create / edit) —
   - Dépense / Entrée switch; for a new entry, defaults to the type of this
     caisse's latest entry (dépense if none).
   - Montant (dinars; parsed only by `utils/currency.ts`, required, > 0).
   - Date: "Aujourd'hui" / "Hier" chips + native date picker; default today.
   - Désignation (free text).
   - Rubrique picker filtered by the entry type, with "Aucune" and
     "+ Nouvelle rubrique" (created global, with the current type as sens).
     An entry whose rubrique no longer matches its type still shows it.
   - Apporteur (entrées only), with suggestions from names already used.
   - Note; photo (Appareil photo / Galerie / Retirer; tap to view full
     screen).
   - "Enregistrer" and, when creating, "Enregistrer et ajouter une autre"
     (keeps date and type, clears the rest).
   - Edit mode: "Supprimer l'opération" with a confirmation.
5. **Rubriques** (from Paramètres and from the rubrique picker) — every
   rubrique with its sens and usage count. Add; rename; merge into another
   (pick the target, confirm with the count moved); delete (confirm; if
   used, the confirmation says how many entries become "sans rubrique").

## Data layer changes

- `rubriques.ts`: `listRubriquesAvecUsage`, `mergeRubrique(from, into)`,
  `deleteRubrique` unassigns instead of refusing.
- `transactions.ts`: filter `rubriqueId: null` = "sans rubrique" (absent =
  no filter); `getLastEntryKind(caisseId)` (entrée/dépense of the last
  entry typed, for the form's default); `getTransaction(id)`;
  `deleteTransaction` returns the removed photo URI.
- `caisses.ts`: `getCaisse(id)` (same shape as a list entry);
  `deleteCaisse` returns the photo URIs of the removed entries.
- Filtered totals are computed in the screen from the filtered rows
  (the list is already loaded; no extra query).

## Code layout

- `src/navigation/types.ts` — new root routes: `CaisseDetail { caisseId }`,
  `CaisseForm { caisseId? }`, `TransactionForm { caisseId, transactionId? }`,
  `Rubriques`.
- `src/features/caisses/` — screens, `queries.ts` (React Query hooks and
  query keys; every mutation invalidates the caisse list, the caisse, its
  transactions and the rubriques), `transactionForm.ts` (pure form state →
  `TransactionInput` conversion with French error messages).
- `src/features/rubriques/` — Rubriques screen + hooks.
- `src/utils/photos.ts` — copy a picked photo into documents, delete files.
- `src/components/` — shared pieces the next modules will reuse: text
  field, amount field, date field, segmented switch, screen error text,
  confirm helper.

## New dependencies

Runtime (via `npx expo install`): `expo-image-picker`, `expo-file-system`,
`@react-native-community/datetimepicker`. Dev: `@testing-library/react-native`.
`app.json`: image-picker plugin with French camera / photo permission texts.
Then `expo prebuild` and a dev client reinstall on the A34 (in-place
upgrade: same package and debug key, so existing data is kept).

## Testing

- Repository tests (TDD) for every data layer change above.
- Unit tests for `transactionForm.ts` (parsing, required fields, entrée vs
  dépense, apporteur dropped for dépenses).
- Hook tests with `@testing-library/react-native` on a real in-memory SQLite:
  adding, editing and deleting an entry refreshes both the transaction list
  (soldes) and the caisse summary — the stale-screen bug the "test
  explicitly" task is really about.
- Manual walkthrough on the A34 over adb, with screenshots checked:
  create caisse → add entries (dépense, entrée, back-dated) → edit amount →
  delete → filter by rubrique and date → photo → rubrique rename / merge /
  delete → cascade delete of a caisse.

## Out of scope

Statistics and charts (Phase 7), Excel export (Phase 8), photo zoom, search
by désignation, caisse-specific rubriques in the UI (the schema keeps them;
the UI only creates global ones).
