# Phase 3 — Ventes module: design

Approved by the son on 2026-09-27. Source requirements: `TASKS.md` → Phase 3,
`ARCHITECTURE.md` (data model: ventes / credits, site totals, resolved
decision R3, open question 4). Follows the Phase 2 design
(`2026-09-27-phase2-caisses-design.md`) for navigation, shared components,
query invalidation and testing.

## Goal

The farmer records his grape sales per site (Mehrine, Borj Touta…) on the
phone instead of the `vente vigne` workbook: each sale's full value, the
part left on credit with the buyer's name, and at a glance the site's
Total ventes, Total encaissé and what is still owed.

Success = the whole flow works on the Galaxy A34; a credit sale creates its
linked `credits` row (type client); every total refreshes right after any
change; nothing is deleted without a confirmation that says what goes with it.

## Decisions (all approved)

| Topic | Decision |
|---|---|
| Structure | Same as Phase 2: root-stack screens, `features/ventes/queries.ts` invalidating everything on each mutation, pure tested form logic, shared components. No shared "ledger" abstraction with caisses. |
| Repayments | **Not in Phase 3** (son's choice): a sale's credit is shown read-only (reste à payer, statut). Recording repayments comes with the Crédits screens in Phase 5. |
| Deleting a sale with repayments | **Cascades** after a confirmation naming the repayments ("Cette vente a 2 remboursements (3 000,000 DT) qui seront aussi supprimés."). Replaces Phase 1's refusal. |
| Deleting a site | Cascades (R3): its ventes, their credits and repayments, after a confirmation stating the counts. Replaces Phase 1's refusal. |
| Editing a sale | Still cannot lower its credit below what was already repaid, nor remove it: an edit never silently drops repayments. |
| Order | Newest first on screen; the repository keeps Excel order with the running total. |
| Site totals order | **Total ventes** first, then **Total encaissé**, then **Reste à crédit** (Phase 1 decision). |

## Screens

All UI text in French, same theme and components as the caisses.

1. **Ventes (tab)** — one card per site: nom, "N ventes", **Total ventes**,
   and "Crédit en cours : X DT" when something is still owed. "Nouveau site"
   button. Empty state: "Aucun site de vente" / "Créez votre premier site,
   par exemple Mehrine ou Borj Touta." Pull-to-refresh.
2. **SiteDetail** — header card: Total ventes (large), Total encaissé,
   Reste à crédit. List newest first; row = date + montant; when on credit a
   line "Client · dont X à crédit — statut" (statut: "À payer",
   "Partiellement payé", "Payé"); the note on one line; right-aligned
   "Total : X" = running Total ventes after this sale. "Nouvelle vente"
   footer button; header pencil → SiteForm. Empty state: "Aucune vente" /
   "Ajoutez la première avec « Nouvelle vente »." Pull-to-refresh.
3. **SiteForm** (create / edit) — nom. Edit: "Supprimer le site" →
   confirmation with counts (0 / 1 / n wording as in Phase 2's messages):
   "Supprimer « Mehrine » et ses 12 ventes ? Cette action est définitive."
   plus, if any credits: " Leurs crédits seront aussi supprimés" and, if
   repayments exist, "(avec 3 remboursements)".
4. **VenteForm** (create / edit) —
   - Date (Aujourd'hui / Hier / calendar), default today.
   - **Montant de la vente** (full value sold), required, > 0.
   - **Comptant / À crédit** switch (default Comptant). À crédit shows:
     **Montant à crédit** (required, > 0, ≤ montant; a "Tout à crédit" chip
     copies the montant), **Client** (required; suggestion chips from
     clients already entered, case/accent-insensitive prefix), optional
     **À payer avant le** date (none / pick / remove).
   - Note (facultatif).
   - "Enregistrer"; create mode: "Enregistrer et ajouter une autre" (keeps
     the date and Comptant/À crédit, clears the rest).
   - Edit mode, sale with credit: read-only line "Reste à payer : X DT"
     (+ "déjà remboursé : Y" if any). "Supprimer la vente" → confirmation
     naming repayments if any.
   - Double-submit guard as in the entry form.
   - Switching back to Comptant keeps nothing on credit (credit 0, client
     and date ignored on save).

## Data layer changes

- `credits.ts`: `deleteCreditForSource(db, source)` — deletes the credit of
  a vente/appro **with its repayments** (for deletions).
  `removeCreditForSource` keeps refusing when repaid (used by edits).
- `ventes.ts`:
  - `deleteVente` cascades via `deleteCreditForSource`.
  - `deleteSite` cascades: repayments of its ventes' credits, the credits,
    the ventes, the site.
  - Split the row type like Phase 2's transactions: `Vente` (the sale and
    its credit: + `creditDateEcheance`, `creditPayeMillimes`,
    `nbRemboursements`) and `VenteLigne extends Vente` (+
    `totalVentesCumuleMillimes`, list only).
  - `getVente(db, id): Vente | null` for the edit form.
  - `SiteResume` + `resteACreditMillimes` (listSites).
  - `getSite(db, id)`: `{ id, nom, nbVentes, nbCredits, nbRemboursements } | null`
    for the delete confirmation.
- Approvisionnement untouched (Phase 4 applies the same deletion cascade —
  noted in TASKS.md).

## Code layout

- `src/navigation/types.ts` — routes `SiteDetail { siteId }`,
  `SiteForm { siteId? }`, `VenteForm { siteId, venteId? }`.
- `src/features/ventes/` — `VentesScreen` (tab), `SiteDetailScreen`,
  `SiteFormScreen`, `VenteFormScreen`, `VenteRow`, `queries.ts`,
  `venteForm.ts` (pure), `messages.ts` (confirmations).
- Shared, extracted from the caisse form (small targeted refactor):
  `src/utils/amountInput.ts` (`readAmount(text)` → millimes or the French
  error), `src/utils/suggestions.ts` (`suggestions(names, typed)`),
  `src/components/OptionalDateField.tsx`.

## Testing

- Repository (TDD): sale deletion with repayments cascades; site deletion
  with repaid credits cascades (paiements gone, other sites untouched);
  editing still refuses to drop repaid credit; `getVente`, `getSite`,
  `listSites` reste.
- Pure: `venteForm.ts` (amount errors, credit ≤ montant, client required,
  Comptant drops credit fields, due date passthrough, next-after-save,
  from-vente round trip), `amountInput.ts`, `suggestions.ts`,
  `messages.ts` (0 / 1 / n wordings).
- Hooks (real SQLite): adding / editing / deleting a sale refreshes the
  list's running totals, the three site totals and the sites list.
- Device: walkthrough on the A34 on a test site (cash sale, credit sale
  with new client, returning client suggestion, due date, edit, back-dated
  sale, delete sale, site cascade delete), check in the phone's database
  that a credit sale created its `credits` row (type client, source vente),
  then remove everything and compare the database with the pre-install copy.

## Out of scope

Recording repayments and credit reminders (Phase 5), filters on sales,
client management screen, changes to Approvisionnement.
