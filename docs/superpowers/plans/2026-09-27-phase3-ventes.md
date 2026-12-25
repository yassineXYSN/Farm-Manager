# Phase 3 — Ventes module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The farmer records his grape sales per site — full value, part on credit with the buyer — and sees each site's Total ventes, Total encaissé and Reste à crédit, with the running total per sale.

**Architecture:** Same shape as Phase 2. Repositories in `src/db/ventes.ts` / `credits.ts` gain the cascading deletes and the reads the screens need (TDD, real SQLite). `src/features/ventes/queries.ts` wraps them; every mutation invalidates the `['ventes']` and `['credits']` prefixes. Pure form logic in `venteForm.ts`, confirmation texts in `messages.ts`, both unit-tested. Screens on the root stack, built from the Phase 2 components.

**Tech Stack:** Expo SDK 57, React Native 0.86, TypeScript strict, React Navigation 7, @tanstack/react-query 5, expo-sqlite, Jest (jest-expo) + @testing-library/react-native 14. No new dependency, no native change (no dev client rebuild).

**Spec:** `docs/superpowers/specs/2026-09-27-phase3-ventes-design.md`

## Global Constraints

- UI text in French, the farmer's vocabulary: Site, Vente, Montant de la vente, Comptant, À crédit, Client, Total ventes, Total encaissé, Reste à crédit, Remboursement.
- Money: whole millimes; parse/format only via `src/utils/currency.ts` (and the new `src/utils/amountInput.ts` built on it).
- Dates: `'YYYY-MM-DD'`; only `src/utils/dates.ts` converts.
- Screens never write SQL; `DomainError` messages shown as-is, others via `errorMessage`.
- Site totals order: **Total ventes**, then **Total encaissé**, then **Reste à crédit**.
- No repayment recording in this phase (Phase 5).
- Every tappable ≥ 52 dp; bottom buttons in `ScreenFooter`; forms in `KeyboardAwareScreen` (Phase 2 device fixes).
- Confirmation texts must read correctly for 0, 1 and n (Phase 2 finding).
- Run `npm test` and `npm run typecheck` (from `app/`) before every commit; commits end with the Co-Authored-By and Claude-Session lines.

## Review Focus

1. **Credit fields typed wrong** (credit larger than the sale, "abc", empty client while "À crédit") → a French message on the right field and nothing saved. Test: Task 3 `toVenteInput` cases.
2. **"À crédit" filled in, then switched back to "Comptant"** → saved fully paid, no `credits` row. Test: Task 3 `toVenteInput` + Task 4 hook test (no credit row created).
3. **Editing a repaid sale down to Comptant** → refused with the French message, repayments intact (an edit never drops repayments). Test: Task 1 repository test.
4. **Returning client typed another way** ("karim", "KEF") → suggestion chips offer "Karim" (accent/case-insensitive prefix), and the same client row is reused. Test: Task 2 `suggestions` tests (existing repository test covers case).
5. **Deleting one site while another exists** → only that site's ventes, credits and repayments go. Test: Task 1 repository test.

---

## File map

| File | Responsibility |
|---|---|
| `src/db/credits.ts` (modify) | + `deleteCreditForSource` (credit + repayments) |
| `src/db/ventes.ts` (modify) | `Vente` / `VenteLigne` split with credit details, `getVente`, `getSite`, `listSites` reste, cascading `deleteVente` / `deleteSite` |
| `src/utils/amountInput.ts` (create) | `readAmount(text, messages?)` — required positive amount or French error |
| `src/utils/suggestions.ts` (create) | `suggestions(noms, typed, max?)` |
| `src/features/caisses/transactionForm.ts`, `TransactionFormScreen.tsx` (modify) | use the two helpers |
| `src/features/ventes/venteForm.ts` (create) | form state ↔ `VenteInput` |
| `src/features/ventes/messages.ts` (create) | delete confirmations + credit status labels |
| `src/features/ventes/queries.ts` (create) | keys + hooks |
| `src/components/OptionalDateField.tsx` (create) | date that can be empty |
| `src/features/ventes/*Screen.tsx`, `VenteRow.tsx` | screens |
| `src/navigation/types.ts`, `RootNavigator.tsx` | routes |
| `ARCHITECTURE.md`, `TASKS.md` | decisions R5/R6, Phase 3/4 notes |

---

### Task 1: Cascading deletes and the reads the screens need

**Files:** Modify `app/src/db/credits.ts`, `app/src/db/ventes.ts`; Test `app/src/db/__tests__/ventes.test.ts`; Docs `ARCHITECTURE.md`, `TASKS.md`.

**Interfaces — Produces:**
- `deleteCreditForSource(db: Db, source: CreditSource): Promise<void>` (no transaction of its own; callers wrap).
- `interface Vente { id; siteId; date; montantMillimes; montantCreditMillimes; clientId: number | null; clientNom: string | null; note: string | null; creditId: number | null; creditStatut: CreditStatut | null; creditResteMillimes: number | null; creditPayeMillimes: number | null; creditDateEcheance: string | null; nbRemboursements: number }`
- `interface VenteLigne extends Vente { totalVentesCumuleMillimes: number }`
- `getVente(db, id): Promise<Vente | null>`
- `interface SiteResume { id; nom; totalVentesMillimes; nbVentes; resteACreditMillimes }`
- `interface SiteInfo { id; nom; nbVentes; nbCredits; nbRemboursements }`, `getSite(db, id): Promise<SiteInfo | null>`
- `deleteVente` / `deleteSite` cascade (credits + repayments).

- [ ] **Step 1: Failing tests** (ventes.test.ts). Change the "protects repayments" test to stop asserting that `deleteVente` rejects; replace "refuses to delete a site whose credits already received repayments"; update the `listSites` expectation. New tests:

```ts
const count = async (table: string) =>
  (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`, []))!.n;

it('refuses an edit that would drop a repaid credit, even to comptant', async () => {
  const vente = await createVente(db, mehrine, { date: '2026-08-22', montantMillimes: 1700 * DT, montantCreditMillimes: 1700 * DT, clientNom: 'Karim' });
  const [credit] = await listCredits(db);
  await recordPaiement(db, credit.id, { date: '2026-08-27', montantMillimes: 1000 * DT });

  await expect(updateVente(db, vente, { date: '2026-08-22', montantMillimes: 1700 * DT })).rejects.toThrow(DomainError);
  expect(await count('paiements_credit')).toBe(1);
});

it('deletes a sale together with its credit and the repayments already received', async () => {
  const vente = await createVente(db, mehrine, { date: '2026-08-22', montantMillimes: 1700 * DT, montantCreditMillimes: 1700 * DT, clientNom: 'Karim' });
  const [credit] = await listCredits(db);
  await recordPaiement(db, credit.id, { date: '2026-08-27', montantMillimes: 1000 * DT });

  await deleteVente(db, vente);

  expect([await count('ventes'), await count('credits'), await count('paiements_credit')]).toEqual([0, 0, 0]);
});

it('reads one sale with its credit details for editing', async () => {
  const vente = await createVente(db, mehrine, { date: '2026-08-22', montantMillimes: 1700 * DT, montantCreditMillimes: 1200 * DT, clientNom: 'Karim', dateEcheance: '2026-09-30', note: 'raisin' });
  const [credit] = await listCredits(db);
  await recordPaiement(db, credit.id, { date: '2026-08-27', montantMillimes: 200 * DT });

  expect(await getVente(db, vente)).toEqual({
    id: vente, siteId: mehrine, date: '2026-08-22', montantMillimes: 1700 * DT, montantCreditMillimes: 1200 * DT,
    clientId: expect.any(Number), clientNom: 'Karim', note: 'raisin', creditId: credit.id, creditStatut: 'partiel',
    creditResteMillimes: 1000 * DT, creditPayeMillimes: 200 * DT, creditDateEcheance: '2026-09-30', nbRemboursements: 1,
  });
  expect(await getVente(db, 999)).toBeNull();
});

it('reads a cash sale with no credit details', async () => {
  const vente = await createVente(db, mehrine, { date: '2026-08-13', montantMillimes: 1500 * DT });
  expect(await getVente(db, vente)).toMatchObject({ creditId: null, creditPayeMillimes: null, creditDateEcheance: null, nbRemboursements: 0 });
});
```

Inside `describe('site totals')` (whose `beforeEach` has Karim repaid 1700 and Chedly owing 1000):

```ts
it('lists each site with what is still owed on it', async () => {
  const borjTouta = await createSite(db, 'Borj Touta');
  await createVente(db, borjTouta, { date: '2026-08-13', montantMillimes: 2900 * DT });
  expect(await listSites(db)).toEqual([
    { id: mehrine, nom: 'Mehrine', totalVentesMillimes: 7200 * DT, nbVentes: 3, resteACreditMillimes: 1000 * DT },
    { id: borjTouta, nom: 'Borj Touta', totalVentesMillimes: 2900 * DT, nbVentes: 1, resteACreditMillimes: 0 },
  ]);
});

it('counts what deleting the site would remove', async () => {
  expect(await getSite(db, mehrine)).toEqual({ id: mehrine, nom: 'Mehrine', nbVentes: 3, nbCredits: 2, nbRemboursements: 1 });
  expect(await getSite(db, 999)).toBeNull();
});

it('deletes a site with its sales, their credits and repayments, and nothing of another site', async () => {
  const borjTouta = await createSite(db, 'Borj Touta');
  await createVente(db, borjTouta, { date: '2026-08-13', montantMillimes: 2900 * DT, montantCreditMillimes: 900 * DT, clientNom: 'Karim' });
  const [borjCredit] = (await listCredits(db)).filter((c) => c.montantTotalMillimes === 900 * DT);
  await recordPaiement(db, borjCredit.id, { date: '2026-08-20', montantMillimes: 100 * DT });

  await deleteSite(db, mehrine);

  expect((await listSites(db)).map((s) => s.nom)).toEqual(['Borj Touta']);
  expect((await listCredits(db, { includeSoldes: true })).map((c) => c.id)).toEqual([borjCredit.id]);
  expect(await count('paiements_credit')).toBe(1);
});
```

(Move `count` to the top of the `describe('ventes')` block so both groups use it; the `keeps each site separate` test keeps only its `getSiteTotals` assertion, its `listSites` assertion moves to the new test.)

- [ ] **Step 2: Run** `npx jest src/db/__tests__/ventes.test.ts` — FAIL (`getVente`/`getSite` missing, deletes refuse, no `resteACreditMillimes`).
- [ ] **Step 3: Implement.**
  - `credits.ts`:
    ```ts
    /** Deletes the credit of a vente / approvisionnement being deleted, repayments included (decision R6). */
    export async function deleteCreditForSource(db: Db, source: CreditSource): Promise<void> {
      const existing = await findForSource(db, source);
      if (!existing) return;
      await db.runAsync('DELETE FROM paiements_credit WHERE credit_id = ?', [existing.id]);
      await db.runAsync('DELETE FROM credits WHERE id = ?', [existing.id]);
    }
    ```
  - `ventes.ts`: shared `VENTE_COLUMNS` / `VENTE_FROM`:
    ```sql
    v.id, v.site_id AS siteId, v.date, v.montant_millimes AS montantMillimes,
    v.montant_credit_millimes AS montantCreditMillimes, v.client_id AS clientId, cl.nom AS clientNom, v.note,
    c.id AS creditId, c.statut AS creditStatut,
    c.montant_total_millimes - c.montant_paye_millimes AS creditResteMillimes,
    c.montant_paye_millimes AS creditPayeMillimes, c.date_echeance AS creditDateEcheance,
    (SELECT COUNT(*) FROM paiements_credit p WHERE p.credit_id = c.id) AS nbRemboursements
    -- FROM ventes v LEFT JOIN clients cl ON cl.id = v.client_id
    --      LEFT JOIN credits c ON c.source_type = 'vente' AND c.source_id = v.id
    ```
    `listVentes` adds the running `SUM(...) OVER` column to it; `getVente` = same columns `WHERE v.id = ?`.
    `listSites` via correlated subqueries (total, count, reste over this site's vente credits). `getSite` counts ventes, their credits, their repayments. `deleteVente`: transaction { `deleteCreditForSource`; delete vente }. `deleteSite`: transaction { delete `paiements_credit` of the site's vente credits; delete those credits; delete ventes; delete site }.
- [ ] **Step 4: Run** `npm test` + `npm run typecheck` — PASS (all existing tests too).
- [ ] **Step 5: Docs.** ARCHITECTURE.md "Resolved decisions": add **R5** (repayments recorded from Phase 5; Phase 3 shows credits read-only) and **R6** (deleting a single sale whose credit has repayments cascades after a confirmation naming them; editing still never drops repayments). Update R3's sentence about `deleteSite` ("changes to cascade in Phase 3" → "cascades since Phase 3"). TASKS.md Phase 4: note that deleting a repaid approvisionnement follows R6 (`deleteApprovisionnement` → `deleteCreditForSource`).
- [ ] **Step 6: Commit** — "Cascade sale and site deletions to their credits and repayments".

---

### Task 2: Shared amount and suggestion helpers

**Files:** Create `app/src/utils/amountInput.ts`, `app/src/utils/suggestions.ts`; tests in `app/src/utils/__tests__/`; Modify `app/src/features/caisses/transactionForm.ts`, `TransactionFormScreen.tsx`.

**Interfaces — Produces:**
- `type AmountReading = { ok: true; millimes: number } | { ok: false; error: string }`
- `readAmount(typed: string, messages?: { missing?: string; zero?: string }): AmountReading` — defaults "Indiquez le montant." / "Le montant doit être supérieur à zéro."; invalid is always "Montant invalide (exemple : 1 500,250)."
- `suggestions(noms: string[], typed: string, max = 5): string[]` — names whose normalized form starts with the normalized typed text, excluding an exact (normalized) match; first `max` in the given order.

- [ ] **Step 1: Failing tests**

```ts
// amountInput.test.ts
it.each([['1500', 1_500_000], ['1 500,250', 1_500_250], ['1.500', 1_500], [' 12 ', 12_000]])('reads "%s"', (t, m) => {
  expect(readAmount(t)).toEqual({ ok: true, millimes: m });
});
it.each([['', 'Indiquez le montant.'], ['abc', 'Montant invalide (exemple : 1 500,250).'], ['-5', 'Montant invalide (exemple : 1 500,250).'], ['0', 'Le montant doit être supérieur à zéro.']])('refuses "%s"', (t, e) => {
  expect(readAmount(t)).toEqual({ ok: false, error: e });
});
it('uses the field’s own wording when given', () => {
  const messages = { missing: 'Indiquez le montant à crédit.', zero: 'Le montant à crédit doit être supérieur à zéro.' };
  expect(readAmount(' ', messages)).toEqual({ ok: false, error: 'Indiquez le montant à crédit.' });
  expect(readAmount('0', messages)).toEqual({ ok: false, error: 'Le montant à crédit doit être supérieur à zéro.' });
});

// suggestions.test.ts
const noms = ['Karim', 'Chedly Mabrouk', 'Kéfi Ahmed', 'Anis', 'association', 'Adel', 'Ali', 'Anis'];
it('offers names starting like what is typed, ignoring case and accents', () => {
  expect(suggestions(noms, 'kef')).toEqual(['Karim', 'Kéfi Ahmed']);
});
it('hides the name once typed exactly', () => {
  expect(suggestions(noms, 'karim')).toEqual(['Kéfi Ahmed']);
});
it('offers at most five names, in the given order, when nothing is typed', () => {
  expect(suggestions(noms, '')).toEqual(['Karim', 'Chedly Mabrouk', 'Kéfi Ahmed', 'Anis', 'association']);
  expect(suggestions(noms, 'a', 2)).toEqual(['Anis', 'association']);
});
```

- [ ] **Step 2: Run** — FAIL (modules missing).
- [ ] **Step 3: Implement** both helpers; `transactionForm.toTransactionInput` uses `readAmount(state.montant)`; `TransactionFormScreen` imports `suggestions` from `utils/suggestions` and drops its local copy.
- [ ] **Step 4: Run** `npm test` (the existing transactionForm tests must stay green unchanged) + typecheck — PASS.
- [ ] **Step 5: Commit** — "Share amount parsing and name suggestions between forms".

---

### Task 3: Sale form logic and confirmation texts

**Files:** Create `app/src/features/ventes/venteForm.ts`, `app/src/features/ventes/messages.ts`; tests in `app/src/features/ventes/__tests__/`.

**Interfaces — Consumes:** `Vente`, `VenteInput` (Task 1), `readAmount` (Task 2), `millimesToInput`, `formatDinars`, `CreditStatut`.
**Produces:**
- `type ModePaiement = 'comptant' | 'credit'`
- `interface VenteFormState { date: string; montant: string; mode: ModePaiement; montantCredit: string; clientNom: string; dateEcheance: string | null; note: string }`
- `interface VenteFormErrors { montant?: string; montantCredit?: string; clientNom?: string }`
- `emptyVenteForm(date: string): VenteFormState` (mode comptant)
- `fromVente(v: Vente): VenteFormState`
- `toVenteInput(s: VenteFormState): { ok: true; input: VenteInput } | { ok: false; errors: VenteFormErrors }` — collects every error at once.
- `nextVenteAfterSave(s): VenteFormState` — `{ ...emptyVenteForm(s.date), mode: s.mode }`
- `messageSupprimerVente(v: { creditPayeMillimes: number | null; nbRemboursements: number }): string`
- `messageSupprimerSite(nom: string, c: { nbVentes: number; nbCredits: number; nbRemboursements: number }): string`
- `statutCreditLabel(statut: CreditStatut): string`

- [ ] **Step 1: Failing tests**

```ts
const base = emptyVenteForm('2026-09-27');
const credit = { ...base, montant: '5000', mode: 'credit' as const, montantCredit: '1700', clientNom: ' Karim ' };

it('saves a cash sale with nothing on credit', () => {
  expect(toVenteInput({ ...base, montant: '1500', note: ' ' })).toEqual({
    ok: true, input: { date: '2026-09-27', montantMillimes: 1_500_000, montantCreditMillimes: 0, clientNom: null, dateEcheance: null, note: null },
  });
});
it('saves the credit part, the client and the due date', () => {
  expect(toVenteInput({ ...credit, dateEcheance: '2026-10-15', note: 'raisin' })).toEqual({
    ok: true, input: { date: '2026-09-27', montantMillimes: 5_000_000, montantCreditMillimes: 1_700_000, clientNom: 'Karim', dateEcheance: '2026-10-15', note: 'raisin' },
  });
});
it('forgets the credit fields once switched back to comptant', () => {
  expect(toVenteInput({ ...credit, mode: 'comptant', dateEcheance: '2026-10-15' })).toEqual({
    ok: true, input: expect.objectContaining({ montantCreditMillimes: 0, clientNom: null, dateEcheance: null }),
  });
});
it.each([
  [{ montant: '' }, { montant: 'Indiquez le montant.' }],
  [{ montantCredit: '' }, { montantCredit: 'Indiquez le montant à crédit.' }],
  [{ montantCredit: 'abc' }, { montantCredit: 'Montant invalide (exemple : 1 500,250).' }],
  [{ montantCredit: '0' }, { montantCredit: 'Le montant à crédit doit être supérieur à zéro.' }],
  [{ montantCredit: '5000,001' }, { montantCredit: 'Le montant à crédit ne peut pas dépasser le montant de la vente.' }],
  [{ clientNom: '  ' }, { clientNom: 'Indiquez le client qui achète à crédit.' }],
  [{ montant: 'x', clientNom: '' }, { montant: 'Montant invalide (exemple : 1 500,250).', clientNom: 'Indiquez le client qui achète à crédit.' }],
])('refuses %j', (changes, errors) => {
  expect(toVenteInput({ ...credit, ...changes })).toEqual({ ok: false, errors });
});
it('accepts a sale entirely on credit', () => {
  expect(toVenteInput({ ...credit, montantCredit: '5000' })).toMatchObject({ ok: true, input: { montantCreditMillimes: 5_000_000 } });
});
it('round-trips a sale being edited', () => {
  const v: Vente = { id: 1, siteId: 1, date: '2026-08-22', montantMillimes: 4_110_000, montantCreditMillimes: 1_100_500, clientId: 2, clientNom: 'Chedly Mabrouk', note: null, creditId: 3, creditStatut: 'ouvert', creditResteMillimes: 1_100_500, creditPayeMillimes: 0, creditDateEcheance: '2026-09-17', nbRemboursements: 0 };
  const s = fromVente(v);
  expect(s).toEqual({ date: '2026-08-22', montant: '4110', mode: 'credit', montantCredit: '1100,5', clientNom: 'Chedly Mabrouk', dateEcheance: '2026-09-17', note: '' });
  expect(toVenteInput(s)).toMatchObject({ ok: true, input: { montantMillimes: 4_110_000, montantCreditMillimes: 1_100_500 } });
});
it('reads a cash sale as comptant', () => {
  expect(fromVente({ id: 1, siteId: 1, date: '2026-08-13', montantMillimes: 1_500_000, montantCreditMillimes: 0, clientId: null, clientNom: null, note: 'x', creditId: null, creditStatut: null, creditResteMillimes: null, creditPayeMillimes: null, creditDateEcheance: null, nbRemboursements: 0 }))
    .toEqual({ date: '2026-08-13', montant: '1500', mode: 'comptant', montantCredit: '', clientNom: '', dateEcheance: null, note: 'x' });
});
it('keeps the day and the mode for the next sale', () => {
  expect(nextVenteAfterSave({ ...credit, date: '2026-08-01', note: 'n' })).toEqual({ ...emptyVenteForm('2026-08-01'), mode: 'credit' });
});

// messages.test.ts
it.each([
  [{ creditPayeMillimes: null, nbRemboursements: 0 }, 'Supprimer cette vente ? Cette action est définitive.'],
  [{ creditPayeMillimes: 1_000_000, nbRemboursements: 1 }, `Supprimer cette vente ? Le remboursement déjà reçu (${formatDinars(1_000_000)}) sera aussi supprimé. Cette action est définitive.`],
  [{ creditPayeMillimes: 3_000_000, nbRemboursements: 2 }, `Supprimer cette vente ? Les 2 remboursements déjà reçus (${formatDinars(3_000_000)}) seront aussi supprimés. Cette action est définitive.`],
])('messageSupprimerVente %j', (v, m) => {
  expect(messageSupprimerVente(v)).toBe(m);
});
```

```ts
it.each([
  [[0, 0, 0], 'Supprimer « Mehrine » ? Cette action est définitive.'],
  [[1, 0, 0], 'Supprimer « Mehrine » et sa vente ? Cette action est définitive.'],
  [[12, 0, 0], 'Supprimer « Mehrine » et ses 12 ventes ? Cette action est définitive.'],
  [[12, 1, 0], 'Supprimer « Mehrine » et ses 12 ventes ? Un crédit client sera aussi supprimé. Cette action est définitive.'],
  [[12, 3, 1], 'Supprimer « Mehrine » et ses 12 ventes ? 3 crédits clients seront aussi supprimés, avec un remboursement. Cette action est définitive.'],
  [[12, 3, 2], 'Supprimer « Mehrine » et ses 12 ventes ? 3 crédits clients seront aussi supprimés, avec 2 remboursements. Cette action est définitive.'],
])('messageSupprimerSite %j', ([nbVentes, nbCredits, nbRemboursements], m) => {
  expect(messageSupprimerSite('Mehrine', { nbVentes, nbCredits, nbRemboursements })).toBe(m);
});
it('names the state of a credit in his words', () => {
  expect(['ouvert', 'partiel', 'solde'].map((s) => statutCreditLabel(s as CreditStatut))).toEqual(['À payer', 'Partiellement payé', 'Payé']);
});
```

- [ ] **Step 2: Run** — FAIL (modules missing).
- [ ] **Step 3: Implement.** `toVenteInput`: montant via `readAmount`; if mode credit: montantCredit via `readAmount(…, { missing: 'Indiquez le montant à crédit.', zero: 'Le montant à crédit doit être supérieur à zéro.' })`, then `> montant` check (only when both parsed), client required (trimmed). Comptant: credit 0, client/date null. Note trimmed or null.
- [ ] **Step 4: Run** `npm test` + typecheck — PASS.
- [ ] **Step 5: Commit** — "Add sale form logic and confirmation texts".

---

### Task 4: Ventes query hooks + refresh tests

**Files:** Create `app/src/features/ventes/queries.ts`; Test `app/src/features/ventes/__tests__/queries.test.tsx`.

**Interfaces — Produces:**
- `venteKeys = { all: ['ventes'], sites: ['ventes','sites'], site: (id) => ['ventes','site',id], totals: (id) => ['ventes','totals',id], list: (siteId) => ['ventes','list',siteId], vente: (id) => ['ventes','vente',id], clients: ['ventes','clients'] }`
- Queries: `useSites()`, `useSite(id?: number)` (`getSite`, disabled without id), `useSiteTotals(siteId)`, `useVentes(siteId)` (**newest first**), `useVente(id?: number)`, `useClients()` (names).
- Mutations: `useSaveSite()` (`{ id?: number; nom: string }` → id), `useDeleteSite()` (id), `useSaveVente()` (`{ siteId: number; id?: number; input: VenteInput }` → id), `useDeleteVente()` (id). `onSuccess` invalidates `['ventes']` and `['credits']`.

- [ ] **Step 1: Failing test** — same harness as `features/caisses/__tests__/queries.test.tsx` (`jest.mock('../../../db/useDb', …)`, QueryClient with `gcTime: Infinity` for queries **and** mutations; `.rejects` asserted on `mutateAsync` inside `act`, never on `act(...)`):

```tsx
function renderSiteHooks(siteId: number) {
  return renderHook(() => ({
    sites: useSites(), totals: useSiteTotals(siteId), rows: useVentes(siteId), save: useSaveVente(), remove: useDeleteVente(),
  }), { wrapper });
}
const cumuls = (rows?: { montantMillimes: number; totalVentesCumuleMillimes: number }[]) => rows?.map((r) => [r.montantMillimes, r.totalVentesCumuleMillimes]);

it('refreshes the running totals, the site totals and the sites list after a credit sale', async () => {
  const siteId = await createSite(mockDb, 'Mehrine');
  await createVente(mockDb, siteId, { date: '2026-08-13', montantMillimes: 1_500_000 });
  const { result } = await renderSiteHooks(siteId);
  await waitFor(() => expect(cumuls(result.current.rows.data)).toEqual([[1_500_000, 1_500_000]]));

  await act(() => result.current.save.mutateAsync({ siteId, input: { date: '2026-08-22', montantMillimes: 5_000_000, montantCreditMillimes: 1_700_000, clientNom: 'Karim' } }));

  await waitFor(() => expect(cumuls(result.current.rows.data)).toEqual([[5_000_000, 6_500_000], [1_500_000, 1_500_000]]));
  expect(result.current.totals.data).toEqual({ totalVentesMillimes: 6_500_000, totalEncaisseMillimes: 4_800_000, resteACreditMillimes: 1_700_000 });
  expect(result.current.sites.data?.[0]).toMatchObject({ nbVentes: 2, resteACreditMillimes: 1_700_000 });
  expect(await listCredits(mockDb)).toEqual([expect.objectContaining({ type: 'client', sourceType: 'vente', contrepartieNom: 'Karim', montantTotalMillimes: 1_700_000 })]);
});

it('refreshes everything after an edit to comptant and after a delete', async () => {
  const siteId = await createSite(mockDb, 'Mehrine');
  const id = await createVente(mockDb, siteId, { date: '2026-08-22', montantMillimes: 5_000_000, montantCreditMillimes: 1_700_000, clientNom: 'Karim' });
  const { result } = await renderSiteHooks(siteId);
  await waitFor(() => expect(result.current.totals.data?.resteACreditMillimes).toBe(1_700_000));

  await act(() => result.current.save.mutateAsync({ siteId, id, input: { date: '2026-08-22', montantMillimes: 5_000_000 } }));
  await waitFor(() => expect(result.current.totals.data).toEqual({ totalVentesMillimes: 5_000_000, totalEncaisseMillimes: 5_000_000, resteACreditMillimes: 0 }));
  expect(await listCredits(mockDb, { includeSoldes: true })).toEqual([]);

  await act(() => result.current.remove.mutateAsync(id));
  await waitFor(() => expect(result.current.rows.data).toEqual([]));
  expect(result.current.sites.data?.[0]).toMatchObject({ nbVentes: 0, totalVentesMillimes: 0 });
});

it('refuses, in French, an edit that would drop repayments', async () => {
  const siteId = await createSite(mockDb, 'Mehrine');
  const id = await createVente(mockDb, siteId, { date: '2026-08-22', montantMillimes: 1_700_000, montantCreditMillimes: 1_700_000, clientNom: 'Karim' });
  const [credit] = await listCredits(mockDb);
  await recordPaiement(mockDb, credit.id, { date: '2026-08-27', montantMillimes: 1_000_000 });
  const { result } = await renderSiteHooks(siteId);

  await act(async () => {
    await expect(result.current.save.mutateAsync({ siteId, id, input: { date: '2026-08-22', montantMillimes: 1_700_000 } })).rejects.toThrow('remboursements');
  });
});
```

- [ ] **Step 2: Run** — FAIL (no module).
- [ ] **Step 3: Implement** `queries.ts`; `useVentes` uses `select: newestFirst` and `placeholderData: keepPreviousData`.
- [ ] **Step 4: Run** `npm test` + typecheck — PASS. Mutation-check one test (e.g. drop the `['ventes']` invalidation → the refresh test fails), then restore.
- [ ] **Step 5: Commit** — "Add ventes query hooks with refresh tests".

---

### Task 5: Optional date field

**Files:** Create `app/src/components/OptionalDateField.tsx`.

**Interface:** `OptionalDateField { label: string; value: string | null; onChange(iso: string | null): void }` — when `null`: label + `Chip icon="calendar-plus" label="Choisir une date"`; when set: a box like `DateField`'s showing `formatDateFr(value)` (tap = change) + `Chip icon="close" label="Retirer"`. Opens `DatePickerDialog` (value = current or today).

- [ ] **Step 1:** Implement. **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Add an optional date field".

---

### Task 6: Routes, sites list and site form

**Files:** Modify `app/src/navigation/types.ts`, `RootNavigator.tsx`; Replace `app/src/features/ventes/VentesScreen.tsx`; Create `SiteFormScreen.tsx`; stubs `SiteDetailScreen.tsx`, `VenteFormScreen.tsx` (completed in Tasks 7–8).

- Routes: `SiteDetail: { siteId: number }`, `SiteForm: { siteId?: number }`, `VenteForm: { siteId: number; venteId?: number }`. Titles: SiteDetail = site nom (setOptions), SiteForm = "Nouveau site" / "Modifier le site", VenteForm = "Nouvelle vente" / "Modifier la vente".
- **VentesScreen:** `FlatList` of cards (nom 20 bold; "N ventes" via `plural` or "Aucune vente"; right: "Total ventes" label + `Amount kind="solde"`; below when `resteACreditMillimes > 0`: "Crédit en cours : X" in `colors.danger`), `RefreshControl`, `EmptyState icon="fruit-grapes-outline" title="Aucun site de vente" message="Créez votre premier site, par exemple Mehrine ou Borj Touta."`, `ScreenFooter` + `BigButton icon="plus" label="Nouveau site"`.
- **SiteFormScreen:** `KeyboardAwareScreen` + `ScrollView`; `TextField` "Nom du site" (autoFocus on create, placeholder "Ex. : Mehrine"); "Enregistrer" (create → `replace('SiteDetail')`, edit → `goBack`); edit: `BigButton variant="danger" label="Supprimer le site"` → `confirmDestructive({ title: 'Supprimer le site', message: messageSupprimerSite(site.nom, site), confirmLabel: 'Supprimer' })` → `useDeleteSite` → `popToTop()`. Loads `useSite(siteId)`; mounted form component after load (Phase 2 pattern).

- [ ] **Step 1:** Implement. **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Add the sites list and site form".

---

### Task 7: Site detail — sales with running total and site totals

**Files:** Complete `app/src/features/ventes/SiteDetailScreen.tsx`; Create `app/src/features/ventes/VenteRow.tsx`.

- **VenteRow** `{ item: VenteLigne; onPress(id: number): void }` (memo): line 1 `formatDateFr(date)` bold + on the right `Amount kind="vente"` — a new `Amount` kind: the plain value (no "+") in `colors.success`; line 2 when `montantCreditMillimes > 0`: "{clientNom} · dont {formatDinars(credit)} à crédit — {statutCreditLabel}" (`colors.danger` when statut ≠ solde, else muted); line 3 note (1 line, muted italic) if any; line 4 right "Total : " + running total.
- **SiteDetailScreen:** `setOptions` title + header pencil (`HeaderIconButton "pencil-outline"`, a11y "Modifier ou supprimer le site") → `SiteForm { siteId }`; header card: "Total ventes" label + large `formatDinars`, then two lines "Total encaissé : X", "Reste à crédit : X" (red if > 0); `FlatList` newest first with `Separator`, `RefreshControl` (refetch totals + rows), empty state "Aucune vente" / "Ajoutez la première avec « Nouvelle vente ».", `ScreenFooter` "Nouvelle vente" → `VenteForm { siteId }`; row → `VenteForm { siteId, venteId }`; pop to top when `useSite` resolves `null` while focused.

- [ ] **Step 1:** Implement (incl. `Amount` `kind="vente"`). **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Show a site's sales with running total and site totals".

---

### Task 8: Sale form

**Files:** Complete `app/src/features/ventes/VenteFormScreen.tsx`.

- Loads `useVente(venteId)` (edit) and `useClients()`; mounted inner form once loaded; keeps the last loaded sale if it is deleted meanwhile (Phase 2 pattern); "Cette vente n'existe plus" state for a sale never loaded.
- `KeyboardAwareScreen` + `ScrollView` (`keyboardShouldPersistTaps="handled"`, bottom padding + safe-area inset):
  1. `DateField` "Date".
  2. `TextField` "Montant de la vente" `decimal-pad` suffix "DT" (autoFocus on create), error `errors.montant`.
  3. `SegmentedSwitch` Comptant (primary) / À crédit (danger).
  4. When À crédit: `TextField` "Montant à crédit" (error) + `Chip` "Tout à crédit" (copies `montant`); `TextField` "Client" `autoCapitalize="words"` (error) + suggestion `Chip`s from `suggestions(clients, clientNom)`; `OptionalDateField` "À payer avant le (facultatif)".
  5. `TextField` "Note (facultatif)" multiline.
  6. Edit + existing credit: read-only text "Reste à payer : X" (+ " · déjà remboursé : Y" when `creditPayeMillimes > 0`).
  7. Errors (save failure) via `ErrorText`; "Enregistrer"; create: "Enregistrer et ajouter une autre" (secondary) → `nextVenteAfterSave` + 2.5 s "Vente enregistrée. Vous pouvez saisir la suivante."; edit: "Supprimer la vente" (danger) → `confirmDestructive({ title: 'Supprimer la vente', message: messageSupprimerVente(vente), confirmLabel: 'Supprimer' })`.
  8. Synchronous ref guard against double submit + buttons disabled while pending.

- [ ] **Step 1:** Implement. **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Add the sale form with credit part, client and due date".

---

### Task 9: Walkthrough on the Galaxy A34

No native change → no rebuild: start Metro (watch mode, **not** `CI=1`), `adb reverse`, open the dev client. Rules as in Phase 2: snapshot the phone's database first (`run-as … cat files/SQLite/gestion-ferme.db*`), test data named "Test …" and removed afterwards, compare table by table at the end (only `diagnostic_ping` may grow).

- [ ] **Step 1: Walkthrough**, a screenshot/dump checked at each step:
  1. Ventes tab empty state → "Nouveau site" "Test site" → detail with three zero totals.
  2. Cash sale 1500 (today) → Total ventes = Total encaissé = 1 500,000, Reste 0, row Total 1 500,000.
  3. "À crédit": 5000 with 1700 à crédit, client "Test Karim", due date picked, note → header 6 500 / 4 800 / 1 700; row shows "Test Karim · dont 1 700,000 à crédit — À payer"; phone DB has the `credits` row (type client, source vente, 1 700 000, due date).
  4. "Enregistrer et ajouter une autre" keeps date and À crédit; typing "test k" offers the "Test Karim" chip; save → same client id reused (DB).
  5. Back-dated cash sale → placed at its date, later running totals shifted.
  6. Errors: À crédit with empty client, credit > montant → French messages on the fields, nothing saved.
  7. Edit the credit sale to Comptant → Reste à crédit drops, its `credits` row is gone (DB).
  8. Delete one sale (confirmation text) → totals recalculated.
  9. Keyboard: Note / Client fields stay visible with the keyboard open.
  10. Ventes tab card shows Total ventes and "Crédit en cours".
  11. Delete the site (confirmation states ventes and crédits counts) → gone; DB has no leftover ventes/credits/paiements/sites.
  12. Paramètres → "Vérifier la base de données" → 6/6.
- [ ] **Step 2:** Fix what the walkthrough finds (test first when testable; commit each).
- [ ] **Step 3:** TASKS.md Phase 3 ticked with an on-device note. Commit — "Complete Phase 3: ventes module verified on the Galaxy A34".
