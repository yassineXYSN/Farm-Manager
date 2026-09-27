# Phase 2 — Caisses module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The farmer manages his caisses on the phone: caisse list, entries with the running solde per row (newest first), filters, add/edit/delete with an optional receipt photo, and rubrique rename/merge/delete.

**Architecture:** Repositories in `src/db/` gain the few reads/writes the screens need (TDD against real SQLite via better-sqlite3). `src/features/caisses/queries.ts` wraps them in React Query hooks; every mutation invalidates the `['caisses']` and `['rubriques']` prefixes, so no screen can show a stale solde. Detail and form screens are pushed on the root native stack above the tabs. Photos are copied into the documents folder only on save and deleted only after the DB commit.

**Tech Stack:** Expo SDK 57, React Native 0.86, TypeScript strict, React Navigation 7 (native stack + bottom tabs), @tanstack/react-query 5, expo-sqlite, expo-image-picker 57, expo-file-system 57 (`File`/`Directory`/`Paths` API), @react-native-community/datetimepicker 9, Jest (jest-expo) + @testing-library/react-native 14 (async `render`/`renderHook`).

**Spec:** `docs/superpowers/specs/2026-09-27-phase2-caisses-design.md`

## Global Constraints

- UI text in French, the farmer's vocabulary (`CLAUDE.md` glossary): Caisse, Opération, Entrée, Dépense, Solde, Rubrique, Désignation, Apporteur.
- Money: whole millimes everywhere; `src/utils/currency.ts` is the only conversion point (`parseDinars`, `formatDinars`, `millimesToInput`). Screens never multiply/divide by 1000.
- Dates: `'YYYY-MM-DD'` strings; `src/utils/dates.ts` is the only conversion point.
- Screens never write SQL: they call repositories through hooks in `features/*/queries.ts`.
- `DomainError` messages are shown as-is; other errors as "Erreur inattendue : <message>".
- Theme: `src/theme.ts` (`minTouchSize` 52, `fontSize.body` 17). Every tappable ≥ 52 dp high.
- Platform-agnostic code: no Android-only APIs (use the `DateTimePicker` component, not `DateTimePickerAndroid`).
- Runtime deps only via `npx expo install`. `android/` is generated — configure in `app.json`.
- Run `npm test` and `npm run typecheck` (from `app/`) before every commit.
- Commit messages end with the two attribution lines (Co-Authored-By + Claude-Session).

## Review Focus

1. **Amount typed in any local style** ("1.500", "1500,5", " 1 500 ", "0", "abc") → accepted as dinars or refused with a clear French message, never saved wrong. Test: Task 3 `toTransactionInput` cases.
2. **Double tap on "Enregistrer"** → exactly one entry. Test: Task 4 hook test asserts the mutation is `isPending` while running, and Task 9 disables every save button while pending (checked on device).
3. **Switching Dépense ↔ Entrée with an incompatible rubrique selected** (e.g. "Alimentation caisse" then Dépense) → the rubrique is cleared, not silently saved on the wrong side. Test: Task 3 `switchType`.
4. **Photo files already missing** (deleted by a cleaner app) when an entry or caisse is deleted → deletion still succeeds. And a photo URI outside the app's photos folder (e.g. a gallery original) is never deleted. Test: Task 5.
5. **Date filter "Du" after "Au"** → impossible to pick (pickers bounded by each other); and a filter that matches nothing shows "Aucune opération pour ce filtre", not the empty-caisse message. Test: Task 3 `isFilterActive` + Task 8 device check.

---

## File map

| File | Responsibility |
|---|---|
| `src/db/rubriques.ts` (modify) | + `listRubriquesAvecUsage`, `mergeRubrique`; `deleteRubrique` unassigns |
| `src/db/transactions.ts` (modify) | `Transaction` type, `getTransaction`, `getLastEntryKind`, `rubriqueId: null` filter, `deleteTransaction` returns photo URI, `updateTransaction` refuses a vanished row |
| `src/db/caisses.ts` (modify) | + `getCaisse`; `deleteCaisse` returns photo URIs |
| `src/utils/dates.ts` (modify) | + `yesterdayIso`, `isoToLocalDate` |
| `src/utils/errors.ts` (create) | `errorMessage(error)` |
| `src/utils/photos.ts` (create) | `pickPhoto`, `persistPhoto`, `deletePhotos` |
| `src/features/caisses/transactionForm.ts` (create) | pure form state ↔ `TransactionInput`, rubrique compatibility, filter helpers, totals |
| `src/features/caisses/queries.ts` (create) | query keys + hooks for caisses, transactions, rubriques |
| `src/components/*` (create/modify) | `BigButton` variants, `TextField`, `SegmentedSwitch`, `Chip`, `DateField`, `SelectModal`, `TextPromptModal`, `EmptyState`, `confirm.ts` |
| `src/features/caisses/*Screen.tsx` | `CaissesScreen` (tab), `CaisseDetailScreen`, `CaisseFormScreen`, `TransactionFormScreen`, `RubriquePicker.tsx`, `TransactionRow.tsx` |
| `src/features/rubriques/RubriquesScreen.tsx` (create) | manage rubriques |
| `src/navigation/types.ts`, `RootNavigator.tsx` (modify) | new routes |
| `src/features/settings/ParametresScreen.tsx` (modify) | "Gérer les rubriques" entry |
| `app.json` (modify) | image-picker plugin + French permission texts |

---

### Task 1: Rubriques — usage counts, merge, delete-unassign

**Files:**
- Modify: `app/src/db/rubriques.ts`
- Test: `app/src/db/__tests__/rubriques.test.ts`
- Docs: `ARCHITECTURE.md` (Data model notes: rubrique deletion rule)

**Interfaces:**
- Produces:
  - `interface RubriqueAvecUsage extends Rubrique { nbOperations: number }`
  - `listRubriquesAvecUsage(db: Db): Promise<RubriqueAvecUsage[]>` — every rubrique, French-sorted.
  - `mergeRubrique(db: Db, fromId: number, intoId: number): Promise<number>` — returns entries moved.
  - `deleteRubrique(db: Db, id: number): Promise<number>` — returns entries left "sans rubrique".

- [ ] **Step 1: Write the failing tests** (replace the old "refuses to delete a rubrique still used" test)

```ts
it('lists every rubrique with how many entries use it', async () => {
  const caisse = await createCaisse(db, { nom: 'Vignes' });
  const mazout = idOf('Mazout');
  await createTransaction(db, caisse, { date: '2026-01-01', designation: 'a', rubriqueId: mazout, depenseMillimes: 1000 });
  await createTransaction(db, caisse, { date: '2026-01-02', designation: 'b', rubriqueId: mazout, depenseMillimes: 1000 });
  const list = await listRubriquesAvecUsage(db);
  expect(list.find((r) => r.nom === 'Mazout')?.nbOperations).toBe(2);
  expect(list.find((r) => r.nom === 'Zakat')?.nbOperations).toBe(0);
  expect(list.map((r) => r.nom)).toEqual((await listRubriques(db)).map((r) => r.nom));
});

it('deletes a used rubrique and leaves its entries without a rubrique', async () => {
  const caisse = await createCaisse(db, { nom: 'Vignes' });
  await createTransaction(db, caisse, { date: '2026-01-01', designation: 'fuel', rubriqueId: idOf('Mazout'), depenseMillimes: 5000 });
  expect(await deleteRubrique(db, idOf('Mazout'))).toBe(1);
  const [entry] = await listTransactions(db, caisse);
  expect(entry).toMatchObject({ designation: 'fuel', rubriqueId: null, rubriqueNom: null, soldeMillimes: -5000 });
});

it('merges a rubrique into another, moving its entries', async () => {
  const caisse = await createCaisse(db, { nom: 'Vignes' });
  await createTransaction(db, caisse, { date: '2026-01-01', designation: 'x', rubriqueId: idOf('Électricité'), depenseMillimes: 1000 });
  await createTransaction(db, caisse, { date: '2026-01-02', designation: 'y', rubriqueId: idOf('STEG'), depenseMillimes: 2000 });
  expect(await mergeRubrique(db, idOf('Électricité'), idOf('STEG'))).toBe(1);
  const usage = await listRubriquesAvecUsage(db);
  expect(usage.find((r) => r.nom === 'Électricité')).toBeUndefined();
  expect(usage.find((r) => r.nom === 'STEG')).toMatchObject({ nbOperations: 2, sens: 'depense' });
});

it('makes the target two-way when merging an entrée rubrique into a dépense one', async () => {
  await mergeRubrique(db, idOf('Alimentation caisse'), idOf('Divers'));
  expect((await listRubriques(db)).find((r) => r.nom === 'Divers')?.sens).toBe('les_deux');
});

it('refuses to merge a rubrique into itself', async () => {
  await expect(mergeRubrique(db, idOf('Mazout'), idOf('Mazout'))).rejects.toThrow(DomainError);
});

it("refuses to merge into another caisse's own rubrique", async () => {
  const a = await createCaisse(db, { nom: 'A' });
  const b = await createCaisse(db, { nom: 'B' });
  const ownA = await createRubrique(db, { nom: 'Propre A', sens: 'depense', caisseId: a });
  const ownB = await createRubrique(db, { nom: 'Propre B', sens: 'depense', caisseId: b });
  await expect(mergeRubrique(db, ownA, ownB)).rejects.toThrow(DomainError);
  await expect(mergeRubrique(db, idOf('Mazout'), ownB)).rejects.toThrow(DomainError);
});
```

(`idOf(nom)` = helper over `listRubriques(db)` built in `beforeEach`; imports `createCaisse`, `createTransaction`, `listTransactions`, `DomainError`.)

- [ ] **Step 2: Run** `npx jest src/db/__tests__/rubriques.test.ts` — expect FAIL (`listRubriquesAvecUsage`/`mergeRubrique` not exported; delete still refuses).

- [ ] **Step 3: Implement**

```ts
const byNom = (a: { nom: string }, b: { nom: string }) => normalizeLabel(a.nom).localeCompare(normalizeLabel(b.nom));

export interface RubriqueAvecUsage extends Rubrique {
  nbOperations: number;
}

export async function listRubriquesAvecUsage(db: Db): Promise<RubriqueAvecUsage[]> {
  const rows = await db.getAllAsync<RubriqueAvecUsage>(
    `SELECT r.id, r.nom, r.sens, r.caisse_id AS caisseId, COUNT(t.id) AS nbOperations
       FROM rubriques r LEFT JOIN transactions t ON t.rubrique_id = r.id
      GROUP BY r.id`,
    [],
  );
  return rows.sort(byNom);
}

async function getRubrique(db: Db, id: number): Promise<Rubrique> {
  const row = await db.getFirstAsync<Rubrique>('SELECT id, nom, sens, caisse_id AS caisseId FROM rubriques WHERE id = ?', [id]);
  if (!row) throw new Error(`rubrique ${id} not found`);
  return row;
}

/** Moves every entry of `fromId` to `intoId`, then deletes `fromId`. Returns the entries moved. */
export async function mergeRubrique(db: Db, fromId: number, intoId: number): Promise<number> {
  if (fromId === intoId) throw new DomainError('Choisissez une autre rubrique.');
  let moved = 0;
  await db.withTransactionAsync(async () => {
    const from = await getRubrique(db, fromId);
    const into = await getRubrique(db, intoId);
    // A caisse's own rubrique must never end up on another caisse's entries.
    if (into.caisseId !== null && into.caisseId !== from.caisseId) {
      throw new DomainError(`« ${into.nom} » est propre à une autre caisse.`);
    }
    const sens: Sens = from.sens === into.sens ? into.sens : 'les_deux';
    ({ changes: moved } = await db.runAsync('UPDATE transactions SET rubrique_id = ? WHERE rubrique_id = ?', [intoId, fromId]));
    await db.runAsync('UPDATE rubriques SET sens = ? WHERE id = ?', [sens, intoId]);
    await db.runAsync('DELETE FROM rubriques WHERE id = ?', [fromId]);
  });
  return moved;
}

/** Deletes the rubrique; entries that used it are kept, "sans rubrique". Returns how many. */
export async function deleteRubrique(db: Db, id: number): Promise<number> {
  let unassigned = 0;
  await db.withTransactionAsync(async () => {
    ({ changes: unassigned } = await db.runAsync('UPDATE transactions SET rubrique_id = NULL WHERE rubrique_id = ?', [id]));
    await db.runAsync('DELETE FROM rubriques WHERE id = ?', [id]);
  });
  return unassigned;
}
```
`listRubriques` switches to the shared `byNom`. Remove the now-unused `plural` import if nothing else uses it.

- [ ] **Step 4: Run** the rubriques tests, then `npm test` and `npm run typecheck` — all PASS. (Check `selfTest.ts` / other tests don't rely on the old refusal: `grep -rn deleteRubrique src`.)

- [ ] **Step 5: Docs** — ARCHITECTURE.md Data model notes: replace "A rubrique still used by transactions cannot be deleted (rename it instead)." with "Deleting a rubrique keeps its entries, which become "sans rubrique"; merging moves them into another rubrique (which becomes two-way if the sens differ)." TASKS.md Phase 2: add the task line "- [ ] Rubriques screen (Paramètres + picker): rename, merge, delete — decision R4."

- [ ] **Step 6: Commit** — "Let rubriques be merged and deleted while in use".

---

### Task 2: Transactions and caisses reads for the screens

**Files:**
- Modify: `app/src/db/transactions.ts`, `app/src/db/caisses.ts`
- Test: `app/src/db/__tests__/transactions.test.ts`, `app/src/db/__tests__/caisses.test.ts`

**Interfaces:**
- Produces:
  - `interface Transaction { id; caisseId; date; designation; rubriqueId: number | null; rubriqueNom: string | null; entreeMillimes; depenseMillimes; apporteur: string | null; note: string | null; photoUri: string | null }`
  - `interface TransactionAvecSolde extends Transaction { soldeMillimes: number }`
  - `interface TransactionFilter { rubriqueId?: number | null /* null = sans rubrique */; from?: string; to?: string }`
  - `getTransaction(db, id): Promise<Transaction | null>`
  - `getLastEntryKind(db, caisseId): Promise<'entree' | 'depense' | null>` — kind of the most recently *typed* entry (highest id), memo lines ignored.
  - `deleteTransaction(db, id): Promise<string | null>` — the removed photo URI.
  - `updateTransaction` throws `DomainError("Cette opération n'existe plus : elle a été supprimée entre-temps.")` on a vanished id.
  - `getCaisse(db, id): Promise<CaisseResume | null>`
  - `deleteCaisse(db, id): Promise<string[]>` — photo URIs of the removed entries.

- [ ] **Step 1: Failing tests** (transactions.test.ts)

```ts
it('filters the entries without a rubrique', async () => {
  await createTransaction(db, caisse, { date: '2026-01-01', designation: 'sans', depenseMillimes: 1000 });
  await createTransaction(db, caisse, { date: '2026-01-02', designation: 'avec', rubriqueId: mazout, depenseMillimes: 2000 });
  const rows = await listTransactions(db, caisse, { rubriqueId: null });
  expect(rows.map((r) => [r.designation, r.soldeMillimes])).toEqual([['sans', -1000]]);
  expect(await listTransactions(db, caisse, {})).toHaveLength(2);
});

it('reads one entry back for editing', async () => {
  const id = await createTransaction(db, caisse, { date: '2026-01-01', designation: 'x', rubriqueId: mazout, depenseMillimes: 1500, note: 'n', photoUri: 'file:///p.jpg' });
  expect(await getTransaction(db, id)).toEqual({ id, caisseId: caisse, date: '2026-01-01', designation: 'x', rubriqueId: mazout, rubriqueNom: 'Mazout', entreeMillimes: 0, depenseMillimes: 1500, apporteur: null, note: 'n', photoUri: 'file:///p.jpg' });
  expect(await getTransaction(db, 999)).toBeNull();
});

it('tells the kind of the last entry typed, ignoring memo lines and dates', async () => {
  expect(await getLastEntryKind(db, caisse)).toBeNull();
  await createTransaction(db, caisse, { date: '2026-05-01', designation: 'e', entreeMillimes: 1000 });
  await createTransaction(db, caisse, { date: '2026-01-01', designation: 'back-dated d', depenseMillimes: 1000 });
  await createTransaction(db, caisse, { date: '2026-06-01', designation: 'memo' });
  expect(await getLastEntryKind(db, caisse)).toBe('depense');
});

it('returns the photo of a deleted entry so its file can be removed', async () => {
  const id = await createTransaction(db, caisse, { date: '2026-01-01', designation: 'x', depenseMillimes: 1, photoUri: 'file:///p.jpg' });
  expect(await deleteTransaction(db, id)).toBe('file:///p.jpg');
  expect(await deleteTransaction(db, id)).toBeNull();
});

it('refuses to update an entry deleted in the meantime', async () => {
  const id = await createTransaction(db, caisse, { date: '2026-01-01', designation: 'x', depenseMillimes: 1 });
  await deleteTransaction(db, id);
  await expect(updateTransaction(db, id, { date: '2026-01-01', designation: 'y', depenseMillimes: 2 })).rejects.toThrow(DomainError);
});
```

caisses.test.ts:

```ts
it('reads one caisse with its totals', async () => {
  const id = await createCaisse(db, { nom: 'Vignes' });
  await createTransaction(db, id, { date: '2026-01-01', designation: 'a', depenseMillimes: 3000 });
  expect(await getCaisse(db, id)).toEqual({ id, nom: 'Vignes', description: null, totalEntreesMillimes: 0, totalDepensesMillimes: 3000, soldeMillimes: -3000, nbOperations: 1 });
  expect(await getCaisse(db, 999)).toBeNull();
});

it('returns the photos of the entries it deletes', async () => {
  const id = await createCaisse(db, { nom: 'Vignes' });
  await createTransaction(db, id, { date: '2026-01-01', designation: 'a', depenseMillimes: 1, photoUri: 'file:///a.jpg' });
  await createTransaction(db, id, { date: '2026-01-01', designation: 'b', depenseMillimes: 1 });
  expect(await deleteCaisse(db, id)).toEqual(['file:///a.jpg']);
});
```

- [ ] **Step 2: Run** both test files — FAIL.

- [ ] **Step 3: Implement.** `transactions.ts`: split the row type into `Transaction` + `TransactionAvecSolde`; shared column list `TRANSACTION_COLUMNS`; `listTransactions` builds its outer `WHERE` from the filter:

```ts
const where: string[] = [];
const params: SqlValue[] = [caisseId];
if (rubriqueId === null) where.push('rubriqueId IS NULL');
else if (rubriqueId !== undefined) { where.push('rubriqueId = ?'); params.push(rubriqueId); }
if (from) { where.push('date >= ?'); params.push(from); }
if (to) { where.push('date <= ?'); params.push(to); }
// ... `SELECT * FROM (<window query>) ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date, id`
```

`getLastEntryKind`:

```sql
SELECT CASE WHEN entree_millimes > 0 THEN 'entree' ELSE 'depense' END AS kind
  FROM transactions WHERE caisse_id = ? AND (entree_millimes > 0 OR depense_millimes > 0)
 ORDER BY id DESC LIMIT 1
```

`deleteTransaction`: in a transaction, `SELECT photo_uri` then `DELETE`; return the URI or null. `updateTransaction`: `if ((await db.runAsync(UPDATE…)).changes === 0) throw new DomainError(…)`.
`caisses.ts`: one `RESUME_SQL` (`… FROM caisses c LEFT JOIN transactions t … %WHERE% GROUP BY c.id ORDER BY c.id`) shared by `listCaisses` and `getCaisse`; `deleteCaisse` selects `photo_uri … WHERE caisse_id = ? AND photo_uri IS NOT NULL` inside its transaction before deleting, and returns them.

- [ ] **Step 4: Run** `npm test` + `npm run typecheck` — PASS.
- [ ] **Step 5: Commit** — "Add the caisse and entry reads the screens need".

---

### Task 3: Pure form and filter logic

**Files:**
- Create: `app/src/features/caisses/transactionForm.ts`
- Modify: `app/src/utils/dates.ts` (+ `yesterdayIso`, `isoToLocalDate`)
- Create: `app/src/utils/errors.ts`
- Test: `app/src/features/caisses/__tests__/transactionForm.test.ts`, `app/src/utils/__tests__/dates.test.ts`, `app/src/utils/__tests__/errors.test.ts`

**Interfaces:**
- Consumes: `Transaction`, `TransactionInput`, `TransactionFilter` (Task 2), `Rubrique` (Task 1), `parseDinars`, `millimesToInput`.
- Produces:
  - `type TypeOperation = 'entree' | 'depense'`
  - `interface TransactionFormState { type: TypeOperation; montant: string; date: string; designation: string; rubriqueId: number | null; apporteur: string; note: string; photoUri: string | null }`
  - `emptyTransactionForm(type: TypeOperation, date: string): TransactionFormState`
  - `fromTransaction(t: Transaction): TransactionFormState`
  - `toTransactionInput(s: TransactionFormState): { ok: true; input: TransactionInput } | { ok: false; errors: { montant?: string } }`
  - `rubriquesPour(rubriques: Rubrique[], type: TypeOperation): Rubrique[]`
  - `switchType(s: TransactionFormState, type: TypeOperation, rubriques: Rubrique[]): TransactionFormState` — clears an incompatible rubrique.
  - `nextAfterSave(s: TransactionFormState): TransactionFormState` — keeps type and date.
  - `isFilterActive(f: TransactionFilter): boolean`
  - `sumTransactions(rows: { entreeMillimes: number; depenseMillimes: number }[]): { entreesMillimes: number; depensesMillimes: number }`
  - `yesterdayIso(now?: Date): string`, `isoToLocalDate(iso: string): Date`
  - `errorMessage(error: unknown): string`

- [ ] **Step 1: Failing tests**

```ts
const base = emptyTransactionForm('depense', '2026-09-27');

describe('toTransactionInput', () => {
  it.each([
    ['1500', 1_500_000], ['1 500,250', 1_500_250], ['1.500', 1_500], ['1500,5', 1_500_500], [' 12 ', 12_000],
  ])('reads "%s" as %i millimes', (montant, millimes) => {
    expect(toTransactionInput({ ...base, montant })).toEqual({ ok: true, input: expect.objectContaining({ depenseMillimes: millimes, entreeMillimes: 0 }) });
  });
  it.each([
    ['', 'Indiquez le montant.'], ['abc', 'Montant invalide (exemple : 1 500,250).'], ['-5', 'Montant invalide (exemple : 1 500,250).'],
    ['1,2345', 'Montant invalide (exemple : 1 500,250).'], ['0', 'Le montant doit être supérieur à zéro.'],
  ])('refuses "%s"', (montant, message) => {
    expect(toTransactionInput({ ...base, montant })).toEqual({ ok: false, errors: { montant: message } });
  });
  it('puts an entrée in entreeMillimes and keeps its apporteur', () => {
    const r = toTransactionInput({ ...base, type: 'entree', montant: '100', apporteur: ' Amine ' });
    expect(r).toEqual({ ok: true, input: expect.objectContaining({ entreeMillimes: 100_000, depenseMillimes: 0, apporteur: 'Amine' }) });
  });
  it('drops the apporteur of a dépense', () => {
    const r = toTransactionInput({ ...base, montant: '100', apporteur: 'Amine' });
    expect(r.ok && r.input.apporteur).toBeNull();
  });
  it('passes date, désignation, rubrique, note and photo through', () => {
    const r = toTransactionInput({ ...base, montant: '1', designation: ' Gasoil ', rubriqueId: 7, note: ' ', photoUri: 'file:///x.jpg' });
    expect(r).toEqual({ ok: true, input: { date: '2026-09-27', designation: 'Gasoil', rubriqueId: 7, entreeMillimes: 0, depenseMillimes: 1000, apporteur: null, note: null, photoUri: 'file:///x.jpg' } });
  });
});

it('round-trips an entry being edited', () => {
  const t: Transaction = { id: 1, caisseId: 1, date: '2026-01-02', designation: 'd', rubriqueId: 3, rubriqueNom: 'Mazout', entreeMillimes: 0, depenseMillimes: 1_500_250, apporteur: null, note: null, photoUri: null };
  const s = fromTransaction(t);
  expect(s).toMatchObject({ type: 'depense', montant: '1500,25', date: '2026-01-02', rubriqueId: 3 });
  expect(toTransactionInput(s)).toEqual({ ok: true, input: expect.objectContaining({ depenseMillimes: 1_500_250 }) });
});

describe('rubriques and type', () => {
  const rubriques: Rubrique[] = [
    { id: 1, nom: 'Mazout', sens: 'depense', caisseId: null },
    { id: 2, nom: 'Alimentation caisse', sens: 'entree', caisseId: null },
    { id: 3, nom: 'Divers', sens: 'les_deux', caisseId: null },
  ];
  it('offers the rubriques of the right side, two-way ones included', () => {
    expect(rubriquesPour(rubriques, 'depense').map((r) => r.id)).toEqual([1, 3]);
    expect(rubriquesPour(rubriques, 'entree').map((r) => r.id)).toEqual([2, 3]);
  });
  it('clears a rubrique that does not fit the new type', () => {
    expect(switchType({ ...base, type: 'entree', rubriqueId: 2 }, 'depense', rubriques)).toMatchObject({ type: 'depense', rubriqueId: null });
  });
  it('keeps a two-way rubrique when switching', () => {
    expect(switchType({ ...base, rubriqueId: 3 }, 'entree', rubriques)).toMatchObject({ type: 'entree', rubriqueId: 3 });
  });
});

it('keeps type and date for the next entry and clears the rest', () => {
  const s = { ...base, type: 'entree' as const, date: '2026-01-05', montant: '5', designation: 'x', rubriqueId: 2, apporteur: 'A', note: 'n', photoUri: 'file:///x' };
  expect(nextAfterSave(s)).toEqual(emptyTransactionForm('entree', '2026-01-05'));
});

it('knows when a filter is active', () => {
  expect(isFilterActive({})).toBe(false);
  expect(isFilterActive({ rubriqueId: undefined })).toBe(false);
  expect(isFilterActive({ rubriqueId: null })).toBe(true);
  expect(isFilterActive({ from: '2026-01-01' })).toBe(true);
});

it('sums entrées and dépenses', () => {
  expect(sumTransactions([{ entreeMillimes: 5, depenseMillimes: 0 }, { entreeMillimes: 0, depenseMillimes: 3 }])).toEqual({ entreesMillimes: 5, depensesMillimes: 3 });
});
```

dates.test.ts: `yesterdayIso(new Date(2026, 2, 1))` → `'2026-02-28'`; `isoToLocalDate('2026-09-27')` has local year 2026, month 8, date 27. errors.test.ts: `errorMessage(new DomainError('Oups'))` → `'Oups'`; `errorMessage(new Error('boom'))` → `'Erreur inattendue : boom'`; `errorMessage('x')` → `'Erreur inattendue : x'`.

- [ ] **Step 2: Run** — FAIL (modules missing).
- [ ] **Step 3: Implement** the functions above. `toTransactionInput`: trim `montant`; empty → "Indiquez le montant."; `parseDinars` null → "Montant invalide (exemple : 1 500,250)."; 0 → "Le montant doit être supérieur à zéro."; `apporteur` → `type === 'entree' ? optional(apporteur) : null`; note → trimmed or null; désignation trimmed. `isFilterActive` = `f.rubriqueId !== undefined || !!f.from || !!f.to`.
- [ ] **Step 4: Run** `npm test` + typecheck — PASS.
- [ ] **Step 5: Commit** — "Add pure form, filter and error helpers for the caisse screens".

---

### Task 4: React Query hooks + refresh tests

**Files:**
- Create: `app/src/features/caisses/queries.ts`
- Test: `app/src/features/caisses/__tests__/queries.test.tsx`

**Interfaces:**
- Consumes: Tasks 1–3 repositories; `persistPhoto(uri): Promise<string>`, `deletePhotos(uris: string[]): void` from `src/utils/photos.ts` (Task 5; the test mocks the module, so the hook file can be written first against this signature — create `photos.ts` with these two exported signatures as part of Task 5, and in this task add a minimal stub file exporting them if Task 5 isn't done yet).
- Produces:
  - `caisseKeys`, `rubriqueKeys`
  - Queries: `useCaisses()`, `useCaisse(id)`, `useTransactions(caisseId, filter)` (**newest first**), `useTransaction(id?: number)`, `useLastEntryKind(caisseId)`, `useApporteurs()`, `useRubriques(caisseId?: number)`, `useRubriquesAvecUsage()`
  - Mutations: `useSaveCaisse()` (`{ id?: number; input: CaisseInput }` → id), `useDeleteCaisse()` (id), `useSaveTransaction()` (`{ caisseId: number; id?: number; input: TransactionInput; previousPhotoUri: string | null }` → id), `useDeleteTransaction()` (id), `useCreateRubrique()`, `useRenameRubrique()`, `useMergeRubrique()`, `useDeleteRubrique()`
  - Every mutation `onSuccess` invalidates `['caisses']` and `['rubriques']`.

Photo rules inside `useSaveTransaction`'s `mutationFn`:
1. `isNew = input.photoUri !== null && input.photoUri !== previousPhotoUri` → `photoUri = await persistPhoto(input.photoUri)`.
2. Write the DB (create or update). If it throws and `isNew`, `deletePhotos([photoUri])`, rethrow.
3. After success, if `previousPhotoUri && previousPhotoUri !== photoUri`, `deletePhotos([previousPhotoUri])`.
`useDeleteTransaction` / `useDeleteCaisse`: `deletePhotos` with the URIs the repository returned, after it resolved.

- [ ] **Step 1: Failing test** (`queries.test.tsx`):

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { createCaisse } from '../../../db/caisses';
import { createTransaction } from '../../../db/transactions';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { deletePhotos, persistPhoto } from '../../../utils/photos';
import { useCaisse, useDeleteTransaction, useSaveTransaction, useTransactions } from '../queries';

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../../utils/photos', () => ({
  persistPhoto: jest.fn(async (uri: string) => `file:///docs/photos/${uri.split('/').pop()}`),
  deletePhotos: jest.fn(),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function renderCaisseScreenHooks(caisseId: number) {
  return renderHook(() => ({
    caisse: useCaisse(caisseId),
    rows: useTransactions(caisseId, {}),
    save: useSaveTransaction(),
    remove: useDeleteTransaction(),
  }), { wrapper });
}

const soldes = (rows: { designation: string; soldeMillimes: number }[] | undefined) => rows?.map((r) => [r.designation, r.soldeMillimes]);

beforeEach(async () => { mockDb = await createMigratedTestDb(); jest.clearAllMocks(); });

it('shows newest first and refreshes list and caisse after adding an entry', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  await createTransaction(mockDb, caisseId, { date: '2026-01-01', designation: 'a', depenseMillimes: 1000 });
  const { result } = await renderCaisseScreenHooks(caisseId);
  await waitFor(() => expect(soldes(result.current.rows.data)).toEqual([['a', -1000]]));

  await act(() => result.current.save.mutateAsync({ caisseId, input: { date: '2026-01-02', designation: 'b', entreeMillimes: 5000 }, previousPhotoUri: null }));
  await waitFor(() => expect(soldes(result.current.rows.data)).toEqual([['b', 4000], ['a', -1000]]));
  expect(result.current.caisse.data).toMatchObject({ soldeMillimes: 4000, nbOperations: 2 });
});

it('refreshes every later solde after an edit and after a delete', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const first = await createTransaction(mockDb, caisseId, { date: '2026-01-01', designation: 'a', depenseMillimes: 1000 });
  await createTransaction(mockDb, caisseId, { date: '2026-01-02', designation: 'b', depenseMillimes: 2000 });
  const { result } = await renderCaisseScreenHooks(caisseId);
  await waitFor(() => expect(result.current.rows.data).toHaveLength(2));

  await act(() => result.current.save.mutateAsync({ caisseId, id: first, input: { date: '2026-01-01', designation: 'a', depenseMillimes: 500 }, previousPhotoUri: null }));
  await waitFor(() => expect(soldes(result.current.rows.data)).toEqual([['b', -2500], ['a', -500]]));

  await act(() => result.current.remove.mutateAsync(first));
  await waitFor(() => expect(soldes(result.current.rows.data)).toEqual([['b', -2000]]));
  expect(result.current.caisse.data?.soldeMillimes).toBe(-2000);
});

it('copies a new photo on save and deletes the replaced one', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const { result } = await renderCaisseScreenHooks(caisseId);
  const id = await act(() => result.current.save.mutateAsync({ caisseId, input: { date: '2026-01-01', designation: 'a', depenseMillimes: 1, photoUri: 'file:///cache/one.jpg' }, previousPhotoUri: null }));
  expect(persistPhoto).toHaveBeenCalledWith('file:///cache/one.jpg');
  await act(() => result.current.save.mutateAsync({ caisseId, id, input: { date: '2026-01-01', designation: 'a', depenseMillimes: 1, photoUri: 'file:///cache/two.jpg' }, previousPhotoUri: 'file:///docs/photos/one.jpg' }));
  expect(deletePhotos).toHaveBeenLastCalledWith(['file:///docs/photos/one.jpg']);
});

it('deletes the copied photo when saving fails, and keeps the old one', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const { result } = await renderCaisseScreenHooks(caisseId);
  await expect(act(() => result.current.save.mutateAsync({ caisseId, id: 999, input: { date: '2026-01-01', designation: 'a', depenseMillimes: 1, photoUri: 'file:///cache/new.jpg' }, previousPhotoUri: 'file:///docs/photos/old.jpg' }))).rejects.toThrow("n'existe plus");
  expect(deletePhotos).toHaveBeenCalledTimes(1);
  expect(deletePhotos).toHaveBeenCalledWith(['file:///docs/photos/new.jpg']);
});

it('deletes the photo of a deleted entry after the entry is gone', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const id = await createTransaction(mockDb, caisseId, { date: '2026-01-01', designation: 'a', depenseMillimes: 1, photoUri: 'file:///docs/photos/a.jpg' });
  const { result } = await renderCaisseScreenHooks(caisseId);
  await act(() => result.current.remove.mutateAsync(id));
  expect(deletePhotos).toHaveBeenCalledWith(['file:///docs/photos/a.jpg']);
});

it('reports the save as pending while it runs (so the screen can block a double tap)', async () => {
  const caisseId = await createCaisse(mockDb, { nom: 'Vignes' });
  const { result } = await renderCaisseScreenHooks(caisseId);
  let pending: Promise<number> | undefined;
  act(() => { pending = result.current.save.mutateAsync({ caisseId, input: { date: '2026-01-01', designation: 'a', depenseMillimes: 1 }, previousPhotoUri: null }); });
  await waitFor(() => expect(result.current.save.isPending).toBe(true));
  await act(() => pending!);
  await waitFor(() => expect(result.current.save.isPending).toBe(false));
});
```

- [ ] **Step 2: Run** `npx jest src/features/caisses` — FAIL (no `queries.ts`). If the failure is instead an environment error (JSX in test, testing-library setup), fix that first: the file must be `.tsx`; jest-expo handles the transform.
- [ ] **Step 3: Implement `queries.ts`** per the interface list. `useTransactions` uses `select: (rows) => [...rows].reverse()`. Query keys: `caisseKeys = { all: ['caisses'], list: ['caisses', 'list'], detail: (id) => ['caisses', 'detail', id], transactions: (id, filter) => ['caisses', 'transactions', id, filter], transaction: (id) => ['caisses', 'transaction', id], lastKind: (id) => ['caisses', 'lastKind', id], apporteurs: ['caisses', 'apporteurs'] }`, `rubriqueKeys = { all: ['rubriques'], list: (caisseId) => ['rubriques', 'list', caisseId ?? null], usage: ['rubriques', 'usage'] }`. A local `useInvalidate()` returns `() => Promise.all([invalidate ['caisses'], invalidate ['rubriques']])`, awaited in each `onSuccess` so `mutateAsync` resolves after the refetch is triggered.
- [ ] **Step 4: Run** `npm test` + typecheck — PASS.
- [ ] **Step 5: Commit** — "Add caisse query hooks with refresh and photo-lifecycle tests".

---

### Task 5: Photos utility + permissions config

**Files:**
- Create/complete: `app/src/utils/photos.ts`
- Modify: `app/app.json`
- Test: `app/src/utils/__tests__/photos.test.ts`

**Interfaces:**
- Produces:
  - `pickPhoto(source: 'camera' | 'galerie'): Promise<string | null>` — cache URI or null if cancelled/refused (shows a French alert when camera permission is refused).
  - `persistPhoto(cacheUri: string): Promise<string>` — copies into `<documents>/photos/<timestamp>-<random><ext>`, creates the folder if needed.
  - `deletePhotos(uris: string[]): void` — best effort; skips missing files and anything outside `<documents>/photos/`.

- [ ] **Step 1: Failing test** — mock `expo-file-system` with an in-memory fake (`Paths.document` = `{ uri: 'file:///docs/' }`, `Directory`/`File` classes over a `Set<string>` of existing URIs, `File#delete` removes from the set, `File#copy(dest)` adds dest) and `expo-image-picker` / `react-native` `Alert`:

```ts
it('copies a picked photo into the photos folder under a new name', async () => {
  fs.add('file:///cache/ImagePicker/abc.jpg');
  const uri = await persistPhoto('file:///cache/ImagePicker/abc.jpg');
  expect(uri).toMatch(/^file:\/\/\/docs\/photos\/\d+-[a-z0-9]+\.jpg$/);
  expect(fs.has(uri)).toBe(true);
});
it('deletes photos of the app, skipping files already gone', () => {
  fs.add('file:///docs/photos/a.jpg');
  expect(() => deletePhotos(['file:///docs/photos/a.jpg', 'file:///docs/photos/missing.jpg'])).not.toThrow();
  expect(fs.has('file:///docs/photos/a.jpg')).toBe(false);
});
it('never deletes a file outside its photos folder', () => {
  fs.add('file:///storage/DCIM/original.jpg');
  deletePhotos(['file:///storage/DCIM/original.jpg']);
  expect(fs.has('file:///storage/DCIM/original.jpg')).toBe(true);
});
it('returns null when the picker is cancelled', async () => {
  (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({ canceled: true, assets: null });
  expect(await pickPhoto('galerie')).toBeNull();
});
it('explains and returns null when the camera is refused', async () => {
  (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValue({ granted: false });
  expect(await pickPhoto('camera')).toBeNull();
  expect(Alert.alert).toHaveBeenCalled();
});
```

- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** with `import { Directory, File, Paths } from 'expo-file-system'` and `import * as ImagePicker from 'expo-image-picker'`. Picker options: `{ mediaTypes: ['images'], quality: 0.6 }`. Extension: `new File(cacheUri).extension` (normalise to start with "."; default ".jpg"). Folder check: `uri.startsWith(photosDir().uri)`. Errors while deleting are caught and `console.warn`ed. Camera refused → `Alert.alert('Appareil photo', "L'application n'a pas accès à l'appareil photo. Autorisez-le dans les réglages du téléphone.")`.
- [ ] **Step 4: app.json** plugins: `["expo-image-picker", { "photosPermission": "Pour joindre la photo d'un reçu ou d'une facture à une opération.", "cameraPermission": "Pour photographier un reçu ou une facture.", "microphonePermission": false }]`.
- [ ] **Step 5: Run** `npm test` + typecheck — PASS. **Commit** — "Add receipt photo picking and storage" (include the dependency install: package.json, package-lock.json, app.json).

---

### Task 6: Shared UI components

**Files:** Create in `app/src/components/`: `TextField.tsx`, `SegmentedSwitch.tsx`, `Chip.tsx`, `DateField.tsx`, `SelectModal.tsx`, `TextPromptModal.tsx`, `EmptyState.tsx`, `confirm.ts`. Modify `BigButton.tsx`.

**Interfaces (props):**
- `BigButton` + `variant?: 'primary' | 'secondary' | 'danger'` (secondary = white with primary border/text; danger = white with red border/text).
- `TextField { label: string; value: string; onChangeText(v: string): void; error?: string; placeholder?: string; multiline?: boolean; keyboardType?: KeyboardTypeOptions; suffix?: string; autoFocus?: boolean }`
- `SegmentedSwitch<T extends string> { options: { value: T; label: string; color?: string }[]; value: T; onChange(v: T): void }`
- `Chip { label: string; onPress(): void; selected?: boolean; icon?: IconName }` (min height 44, pill)
- `DateField { label: string; value: string /* ISO */; onChange(iso: string): void }` — shows `formatDateFr(value)` in a pressable box + chips "Aujourd'hui" / "Hier"; opens `<DateTimePicker mode="date" value={isoToLocalDate(value)} />` and closes it on any `onChange` event (Android dialog semantics; `event.type === 'set'` → `onChange(todayIso(date))`).
- `SelectModal { visible; title; options: { key: string; label: string; sublabel?: string; danger?: boolean }[]; selectedKey?: string; onSelect(key: string): void; onClose(): void; footer?: ReactNode }` — bottom-sheet style `Modal` (transparent, slide), `FlatList`, rows ≥ 52 dp, check icon on selected, "Annuler" at the bottom.
- `TextPromptModal { visible; title; initialValue?: string; confirmLabel: string; onConfirm(value: string): void | Promise<void>; onClose(): void; error?: string; children?: ReactNode /* extra fields */ }`.
- `EmptyState { icon; title; message }` (a `View`, usable as `ListEmptyComponent`).
- `confirm.ts`: `confirmDestructive({ title, message, confirmLabel }): Promise<boolean>` via `Alert.alert` with "Annuler" (cancel) + confirm (destructive).

- [ ] **Step 1:** Write the components (theme tokens only, `accessibilityRole` on pressables, `accessibilityLabel` where the text alone is ambiguous).
- [ ] **Step 2:** `npm run typecheck` + `npm test` — PASS (components are exercised by screens and on device; no snapshot tests).
- [ ] **Step 3: Commit** — "Add shared form and picker components".

---

### Task 7: Routes, caisse list and caisse form

**Files:**
- Modify: `app/src/navigation/types.ts`, `app/src/navigation/RootNavigator.tsx`
- Replace: `app/src/features/caisses/CaissesScreen.tsx`
- Create: `app/src/features/caisses/CaisseFormScreen.tsx`, `app/src/features/caisses/CaisseDetailScreen.tsx` (stub rendering the caisse name, completed in Task 8), `app/src/features/caisses/TransactionFormScreen.tsx` (stub, Task 9), `app/src/features/rubriques/RubriquesScreen.tsx` (stub, Task 10)

**Interfaces:**
- `RootStackParamList` += `CaisseDetail: { caisseId: number }; CaisseForm: { caisseId?: number }; TransactionForm: { caisseId: number; transactionId?: number }; Rubriques: undefined`.
- Titles: CaisseDetail = caisse nom (set with `navigation.setOptions` once loaded), CaisseForm = "Nouvelle caisse" / "Modifier la caisse", TransactionForm = "Nouvelle opération" / "Modifier l'opération", Rubriques = "Rubriques".

Behavior:
- **CaissesScreen:** `FlatList` of cards (nom bold 20, solde `formatDinars` red if < 0 else green/primary, "N opérations" via `plural`, description muted if any), `RefreshControl` → `refetch`, `EmptyState` ("Aucune caisse", "Créez votre première caisse, par exemple Céréales ou Vignes."), bottom `BigButton icon="plus" label="Nouvelle caisse"` → `CaisseForm {}`. Card → `CaisseDetail`.
- **CaisseFormScreen:** `TextField` Nom (autoFocus when creating), Description (multiline). "Enregistrer" (disabled while pending) → `useSaveCaisse`; create → `navigation.replace('CaisseDetail', { caisseId: newId })`; edit → `goBack()`. Errors via `errorMessage` under the button. Edit mode: `BigButton variant="danger" label="Supprimer la caisse"` → `confirmDestructive({ title: 'Supprimer la caisse', message: nbOperations > 0 ? \`Supprimer « ${nom} » et ses ${plural(n, 'opération')} ? Cette action est définitive.\` : \`Supprimer « ${nom} » ? Cette action est définitive.\`, confirmLabel: 'Supprimer' })` → `useDeleteCaisse` → `navigation.popToTop()`.

- [ ] **Step 1:** Implement; wire routes.
- [ ] **Step 2:** typecheck + tests PASS.
- [ ] **Step 3: Commit** — "Add the caisse list and caisse form screens".

---

### Task 8: Caisse detail — entries, running solde, filters

**Files:**
- Complete: `app/src/features/caisses/CaisseDetailScreen.tsx`
- Create: `app/src/features/caisses/TransactionRow.tsx`, `app/src/features/caisses/RubriquePicker.tsx`

**Interfaces:**
- `TransactionRow { item: TransactionAvecSolde; onPress(): void }` — line 1: `formatDateFr(date)` + désignation (1 line, ellipsized) + camera icon if photo; line 2: rubrique (or "Sans rubrique", muted italic) on the left; amount on the right (dépense `−X` in `colors.danger`, entrée `+X` in `colors.success`); line 3 right-aligned muted: "Solde : X" (red if negative).
- `RubriquePicker { visible; title: string; rubriques: Rubrique[]; selected: number | null | undefined; mode: 'form' | 'filter'; onSelect(id: number | null | undefined): void; onClose(): void; onCreate?(nom: string): Promise<void>; onManage?(): void }` — built on `SelectModal`. Filter mode options: "Toutes les rubriques" (undefined), "Sans rubrique" (null), then rubriques. Form mode: "Aucune" (null), then rubriques; footer: inline "Nouvelle rubrique" `TextField` + "Ajouter" (calls `onCreate`, shows `errorMessage` on failure) and a "Gérer les rubriques" link (`onManage`).

Behavior (CaisseDetailScreen):
- `headerRight`: pencil (`pencil-outline`, a11y "Modifier la caisse") → `CaisseForm { caisseId }`.
- Header card: "Solde actuel" + `formatDinars(solde)` large (red if < 0); small line "Entrées : X · Dépenses : Y".
- Filter row (`Chip`s, horizontally wrapping): "Rubrique : Toutes ▾" / name / "Sans rubrique"; "Du : jj/mm/aaaa" / "Du…"; "Au : …" / "Au…"; "Effacer" only when `isFilterActive`. Date chips open a `DateTimePicker` with `maximumDate` = `to` for "Du" and `minimumDate` = `from` for "Au".
- When active: a line "N opérations · Entrées X · Dépenses Y" from `sumTransactions(rows)`.
- `FlatList` of `TransactionRow` (newest first from `useTransactions`), `RefreshControl`, `ListEmptyComponent`: no filter → `EmptyState` "Aucune opération" / "Ajoutez la première avec « + Opération »."; filter active → "Aucune opération pour ce filtre".
- Bottom `BigButton icon="plus" label="Opération"` → `TransactionForm { caisseId }`. Row → `TransactionForm { caisseId, transactionId }`.
- If `useCaisse` resolves to `null` (deleted elsewhere): `navigation.popToTop()`.

- [ ] **Step 1:** Implement. **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Show a caisse's entries with running solde and filters".

---

### Task 9: Transaction form

**Files:** Complete `app/src/features/caisses/TransactionFormScreen.tsx`.

Behavior:
- Loads `useTransaction(transactionId)` (edit), `useLastEntryKind(caisseId)` (create), `useRubriques(caisseId)`, `useApporteurs()`. Shows a spinner until the initial state can be built; builds it once (`useState` + an init effect guarded by a ref): edit → `fromTransaction`, create → `emptyTransactionForm(lastKind ?? 'depense', todayIso())`.
- Layout in a `ScrollView` (`keyboardShouldPersistTaps="handled"`) inside `KeyboardAvoidingView` (`behavior="padding"` on iOS, `"height"` on Android — verify on the A34 in Task 11 that the Note field and buttons stay reachable with the keyboard open):
  1. `SegmentedSwitch` Dépense (danger color) / Entrée (success color) → `switchType(state, v, rubriques)`.
  2. `TextField` "Montant" `keyboardType="decimal-pad"` `suffix="DT"`, `error={errors.montant}`.
  3. `DateField` "Date".
  4. `TextField` "Désignation".
  5. Rubrique: a pressable field showing the selected rubrique name ("Aucune" if null; for an edited entry whose rubrique is not in `rubriquesPour`, fall back to the full list / `rubriqueNom`), opening `RubriquePicker mode="form"` with `rubriquesPour(rubriques, type)`; `onCreate` → `useCreateRubrique({ nom, sens: type })` then select the new id; `onManage` → `navigate('Rubriques')`.
  6. Entrée only: `TextField` "Apporteur" + up to 5 suggestion `Chip`s from `useApporteurs()` matching the typed prefix (case/accent-insensitive via `normalizeLabel`), hidden when the value equals a suggestion.
  7. `TextField` "Note" multiline.
  8. Photo: if `photoUri`, a 120×160 thumbnail (tap → full-screen `Modal` with `Image resizeMode="contain"` and "Fermer"), plus "Remplacer" and "Retirer"; else `Chip`s "Appareil photo" / "Galerie" → `pickPhoto(source)`.
  9. Buttons: "Enregistrer"; create only: `variant="secondary"` "Enregistrer et ajouter une autre"; edit only: `variant="danger"` "Supprimer l'opération" (confirm "Supprimer cette opération ? Le solde sera recalculé.").
- Every button `disabled` while `save.isPending || remove.isPending` (Review Focus 2).
- Save: `toTransactionInput(state)`; errors → show; ok → `save.mutateAsync({ caisseId, id: transactionId, input, previousPhotoUri: original?.photoUri ?? null })`. "Enregistrer" → `goBack()`. "…ajouter une autre" → `setState(nextAfterSave(state))` and show "Opération enregistrée." for 2 s. Failure → `errorMessage` in red above the buttons.

- [ ] **Step 1:** Implement. **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Add the entry form with rubrique picker, apporteur and photo".

---

### Task 10: Rubriques screen + entry points

**Files:** Complete `app/src/features/rubriques/RubriquesScreen.tsx`; modify `app/src/features/settings/ParametresScreen.tsx`.

Behavior:
- `FlatList` of `useRubriquesAvecUsage()`: nom, sublabel "Dépense" / "Entrée" / "Dépense et entrée" · `plural(n, 'opération')` or "Pas utilisée".
- Tap → `SelectModal` titled with the nom: "Renommer", "Fusionner avec une autre…", "Supprimer" (danger).
  - Renommer → `TextPromptModal` (initial nom) → `useRenameRubrique`.
  - Fusionner → `SelectModal` of the other rubriques → `confirmDestructive({ title: 'Fusionner', message: \`Les ${plural(n, 'opération')} de « A » passeront dans « B », puis « A » sera supprimée.\` (n = 0 → \`« A » sera supprimée et remplacée par « B ».\`), confirmLabel: 'Fusionner' })` → `useMergeRubrique`.
  - Supprimer → `confirmDestructive` with n > 0: \`Supprimer « A » ? Ses ${plural(n, 'opération')} resteront, sans rubrique.\`; n = 0: \`Supprimer « A » ?\` → `useDeleteRubrique`.
- Bottom `BigButton` "Nouvelle rubrique" → `TextPromptModal` with a `SegmentedSwitch` Dépense / Entrée / Les deux → `useCreateRubrique`.
- Errors from any action: `Alert.alert('Rubriques', errorMessage(e))`.
- ParametresScreen: new card "Rubriques" — "Renommez, fusionnez ou supprimez les rubriques." + `BigButton icon="tag-multiple-outline" label="Gérer les rubriques"` → `navigate('Rubriques')`.

- [ ] **Step 1:** Implement. **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Add the rubriques management screen".

---

### Task 11: Device build and walkthrough on the Galaxy A34

**Rules for the walkthrough (it runs on the farmer's real phone):**
- Before installing: open Paramètres → "Vérifier la base de données" and note the "N vérification(s) enregistrée(s)" count — must be unchanged-or-+1 after the upgrade (proves data survived).
- Use a caisse named **"Test Phase 2"** and rubriques **"Test A"**, **"Test B"** created for the test. Never rename/merge/delete his seeded rubriques. Delete everything created at the end (cascade delete of the test caisse is itself a walkthrough step), then confirm the photos folder is empty with `adb shell run-as com.gestionferme.app ls files/photos`.
- Photo: use the **camera** path (not the gallery grid, which would show his personal photos in screenshots).
- `adb shell input text` is ASCII only — test data stays ASCII.
- Screenshots: `adb -s RFCW50PBYBY exec-out screencap -p > <scratchpad>/NN-name.png`, then view each one; element positions from `adb shell uiautomator dump`.

- [ ] **Step 1:** `npx expo prebuild --platform android` (applies the image-picker/datetimepicker plugins), then `npx expo run:android --device <A34>` (in background). Confirm install + launch; record the check count.
- [ ] **Step 2: Walkthrough** — each with a screenshot checked:
  1. Caisses tab empty state (if empty) → create "Test Phase 2" → lands on its detail, solde 0,000 DT.
  2. Add dépense 1500 (rubrique Mazout, today) → solde −1 500,000.
  3. "Enregistrer et ajouter une autre": entrée 2000,5 with apporteur "Amine" (yesterday) → list newest first, each row's solde correct.
  4. Back-dated dépense (date picker, a month ago) → placed at its date, later soldes shifted.
  5. Edit the first dépense to 1000 → every later solde recalculated; header solde updated; Caisses tab card updated.
  6. Delete one entry → soldes recalculated.
  7. Filter: rubrique Mazout → totals line; "Sans rubrique"; date range Du/Au (Au picker can't go before Du); Effacer.
  8. Photo via camera on an entry → thumbnail, full-screen view, 📷 icon on the row; `run-as ls files/photos` shows 1 file.
  9. Keyboard: open Note on the form → field and buttons reachable.
  10. Rubriques: create Test A, Test B; use Test A on an entry; merge Test A → Test B (entry follows); delete Test B (entry becomes "Sans rubrique").
  11. Double-tap "Enregistrer" quickly → one entry only.
  12. Delete caisse "Test Phase 2" → confirmation states the number of opérations → caisse gone; photos folder empty.
  13. Paramètres → "Vérifier la base de données" → all checks OK.
- [ ] **Step 3:** Fix whatever the walkthrough finds (each fix: test if testable, commit).
- [ ] **Step 4:** TASKS.md Phase 2 checkboxes ticked with a one-line on-device note (like Phase 1's). Commit — "Complete Phase 2: caisses module verified on the Galaxy A34".
