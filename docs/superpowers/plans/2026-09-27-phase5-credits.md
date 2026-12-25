# Phase 5 — Crédits unifiés Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One "who owes us / who we owe" module: client and supplier credits together, standalone credits, payments (record / edit / delete) that keep the statut exact, overdue flags, and a local reminder N days before a due date.

**Architecture:** Same shape as Phases 2–4. The migration runner gains a `foreignKeysOff` option, migration 4 rebuilds `credits` (R2), migration 5 adds `parametres`. Repositories in `src/db/credits.ts` / `parametres.ts` / `contreparties.ts` (TDD, real SQLite). `src/features/credits/queries.ts` wraps them; every credit mutation invalidates `['credits']`, `['ventes']`, `['approvisionnements']`. Pure, tested form logic, texts and reminder planning; `expo-notifications` confined to `features/credits/notifications.ts`, driven by a stateless resync hook.

**Tech Stack:** Expo SDK 57, React Native 0.86, TypeScript strict, React Navigation 7, @tanstack/react-query 5, expo-sqlite, **expo-notifications (new native module → dev client rebuild)**, Jest (jest-expo) + @testing-library/react-native 14.

**Spec:** `docs/superpowers/specs/2026-09-27-phase5-credits-design.md`

## Global Constraints

- UI text in French: Crédit, On nous doit, Nous devons, Client / personne, Fournisseur, Motif, Reste à payer, Déjà payé, Enregistrer un paiement, Paiements reçus / Paiements faits, À payer avant le, En retard, Afficher les soldés, Rappels de crédits.
- Money: whole millimes; parse/format only via `src/utils/currency.ts` and `src/utils/amountInput.ts`.
- Dates: `'YYYY-MM-DD'`; only `src/utils/dates.ts` converts.
- Screens never write SQL; `DomainError` messages shown as-is, others via `errorMessage`.
- Statut recomputed in the same transaction as any payment insert / update / delete.
- A cascading delete is confirmed first, naming what goes with it; texts correct for 0, 1 and n.
- A client / fournisseur left with no sale, purchase or credit is removed (R7).
- Never edit a shipped migration (1–3); SQL of new migrations written out in full.
- Every tappable ≥ 52 dp (chips 44); bottom buttons in `ScreenFooter`; forms in `KeyboardAwareScreen` with `useConfirmLeave` and a synchronous double-submit guard.
- Run `npm test` and `npm run typecheck` (from `app/`) before every commit; commits end with the Co-Authored-By and Claude-Session lines; granular commits on `main`.

## Review Focus

1. **The phone's credits table has no rows but its AUTOINCREMENT counter is past 0** (Phase 3–4 test credits were deleted) → after migration 4 a new credit must not reuse id 1. Test: Task 2 "keeps the id counter".
2. **A payment edited upward while other payments exist** → refused if it passes what is owed, nothing changed. Test: Task 4 `updatePaiement` bounds.
3. **Deleting a standalone credit whose person also has a sale** → the credit goes, the client stays (still suggested). Test: Task 4 orphan test.
4. **A credit due today, reminder hour already passed / not yet passed** → none / today at the hour; local time, not UTC. Test: Task 6 `planifierRappels`.
5. **Double tap on "Enregistrer" in the payment form** → one payment. Guarded by the `submitting` ref (Phase 2 pattern); checked on the device.

---

## File map

| File | Responsibility |
|---|---|
| `src/db/migrate.ts` (modify) | `foreignKeysOff` option |
| `src/db/migrations/004_credits_standalone.ts` (create) | rebuild `credits` (R2) |
| `src/db/migrations/005_parametres.ts` (create) | `parametres` table |
| `src/db/contreparties.ts` (create) | clients / fournisseurs lookup + orphan cleanup (moved) |
| `src/db/credits.ts` (modify) | standalone CRUD, `updatePaiement`, richer reads |
| `src/db/parametres.ts` (create) | reminder settings |
| `src/db/selfTest.ts`, `src/features/settings/useDatabaseCheck.ts` (modify) | 8 checks |
| `src/features/credits/creditForm.ts`, `paiementForm.ts`, `messages.ts`, `echeance.ts`, `rappels.ts` | pure logic + texts |
| `src/features/credits/queries.ts` | keys + hooks |
| `src/features/credits/notifications.ts`, `useRappelsSync.ts` | native reminders |
| `src/features/credits/CreditsScreen.tsx`, `CreditRow.tsx`, `CreditDetailScreen.tsx`, `CreditFormScreen.tsx`, `PaiementFormScreen.tsx` | screens |
| `src/features/settings/RappelsCard.tsx`, `src/components/TimeField.tsx` | settings UI |
| `src/navigation/*`, `src/App.tsx` | routes, navigation ref, sync hook |
| `app.json`, `package.json` | expo-notifications |
| `ARCHITECTURE.md`, `TASKS.md` | decisions R8–R11, Phase 5 ticks |

---

### Task 1: Migration runner — "foreign keys off" option

**Files:** Modify `app/src/db/migrate.ts`; Test `app/src/db/__tests__/migrate.test.ts`.

**Produces:** `interface Migration { version; name; up(db); foreignKeysOff?: boolean }`.

- [ ] **Step 1: Failing tests** (append to `describe('migrate')`):

```ts
const foreignKeys = async (conn: typeof db) =>
  (await conn.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys', []))?.foreign_keys;

// parent/child like credits/paiements_credit, and the R2 rebuild of the parent.
const parentChild: Migration = {
  version: 1,
  name: 'parent and child',
  up: (conn) =>
    conn.execAsync(`
      CREATE TABLE parent (id INTEGER PRIMARY KEY, a TEXT NOT NULL);
      CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES parent (id));
      INSERT INTO parent VALUES (1, 'x');
      INSERT INTO child VALUES (1, 1);`),
};
const rebuildParent = (foreignKeysOff: boolean): Migration => ({
  version: 2,
  name: 'rebuild parent',
  foreignKeysOff,
  up: (conn) =>
    conn.execAsync(`
      CREATE TABLE parent_new (id INTEGER PRIMARY KEY, a TEXT);
      INSERT INTO parent_new SELECT id, a FROM parent;
      DROP TABLE parent;
      ALTER TABLE parent_new RENAME TO parent;`),
});

it('rebuilds a table other rows point to when foreign keys are off, and turns them back on', async () => {
  await db.execAsync('PRAGMA foreign_keys = ON');
  await migrate(db, [parentChild, rebuildParent(true)]);
  expect(await db.getAllAsync('SELECT * FROM child', [])).toEqual([{ id: 1, parent_id: 1 }]);
  expect(await foreignKeys(db)).toBe(1);
  expect(await userVersion(db)).toBe(2);
});

it('cannot do the same rebuild with foreign keys on (why the option exists, decision R2)', async () => {
  await db.execAsync('PRAGMA foreign_keys = ON');
  await expect(migrate(db, [parentChild, rebuildParent(false)])).rejects.toThrow();
  expect(await userVersion(db)).toBe(1);
});

it('rolls back when the migration leaves a row pointing nowhere, and still turns foreign keys back on', async () => {
  await db.execAsync('PRAGMA foreign_keys = ON');
  const orphaning: Migration = { version: 2, name: 'orphan', foreignKeysOff: true, up: (conn) => conn.execAsync('DELETE FROM parent') };
  await expect(migrate(db, [parentChild, orphaning])).rejects.toThrow(/child/);
  expect(await db.getAllAsync('SELECT id FROM parent', [])).toEqual([{ id: 1 }]);
  expect(await userVersion(db)).toBe(1);
  expect(await foreignKeys(db)).toBe(1);
});

it('leaves foreign keys as they were for a database that had them off', async () => {
  await migrate(db, [parentChild, rebuildParent(true)]);
  expect(await foreignKeys(db)).toBe(0);
});
```

- [ ] **Step 2: Run** `npx jest src/db/__tests__/migrate.test.ts` — FAIL (the option is ignored: rebuild fails at COMMIT; orphan not detected).
- [ ] **Step 3: Implement** in `migrate.ts`:

```ts
export interface Migration {
  version: number;
  name: string;
  up(db: Db): Promise<void>;
  /**
   * Runs with foreign keys off (decision R2): needed to rebuild a table other
   * rows point to, which SQLite otherwise rejects at COMMIT. The runner checks
   * that every reference still resolves before committing.
   */
  foreignKeysOff?: boolean;
}

async function applyWithForeignKeysOff(db: Db, migration: Migration) {
  const before = (await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys', []))?.foreign_keys ?? 0;
  await db.execAsync('PRAGMA foreign_keys = OFF');
  try {
    const now = (await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys', []))?.foreign_keys;
    if (now !== 0) {
      // SQLite ignores the pragma inside a transaction: never rebuild unprotected.
      throw new Error(`Migration ${migration.version} needs foreign keys off, which is impossible inside a transaction`);
    }
    await db.withTransactionAsync(async () => {
      await migration.up(db);
      const broken = await db.getAllAsync<{ table: string; parent: string }>('PRAGMA foreign_key_check', []);
      if (broken.length > 0) {
        const pairs = [...new Set(broken.map((row) => `${row.table} → ${row.parent}`))].join(', ');
        throw new Error(`Migration ${migration.version} left rows pointing nowhere: ${pairs}`);
      }
      await db.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
  } finally {
    await db.execAsync(`PRAGMA foreign_keys = ${before ? 'ON' : 'OFF'}`);
  }
}
```

and in the loop: `if (migration.foreignKeysOff) { await applyWithForeignKeysOff(db, migration); continue; }`.
- [ ] **Step 4: Run** `npm test` + `npm run typecheck` — PASS.
- [ ] **Step 5: Commit** — "Let a migration run with foreign keys off (decision R2)".

---

### Task 2: Migration 4 — credits rebuilt for standalone credits

**Files:** Create `app/src/db/migrations/004_credits_standalone.ts`; Modify `migrations/index.ts`, `app/src/db/credits.ts` (types only); Test `app/src/db/__tests__/migrations.test.ts`.

**Produces:** `credits.source_type` / `source_id` nullable (both or neither), `credits.motif TEXT`; `Credit.sourceType: 'vente' | 'approvisionnement' | null`, `Credit.sourceId: number | null`, `Credit.motif: string | null`.

- [ ] **Step 1: Failing tests** (`describe('migration 4: standalone credits')`): build a v3 database (`configureDatabase` + `migrate(db, MIGRATIONS.slice(0, 3))`) holding a site, a credit sale (Karim, 1 700 DT, due 2026-09-30) with two repayments, a credit purchase (Station Agil, 700 DT) with one repayment, and one deleted credit sale (so `sqlite_sequence` for credits is ahead of `MAX(id)`), all through the real repositories. Snapshot `SELECT * FROM credits ORDER BY id`, `SELECT * FROM paiements_credit ORDER BY id`, `SELECT seq FROM sqlite_sequence WHERE name = 'credits'`. Then `migrate(db, MIGRATIONS)`:
  - every credit row equals its snapshot plus `motif: null`; paiements identical; seq identical; `PRAGMA foreign_keys` = 1; `PRAGMA foreign_key_check` empty; `user_version` = `MIGRATIONS.length`;
  - `recordPaiement` on the Karim credit still works and recomputes the statut;
  - a raw insert with `source_type`/`source_id` NULL and a motif is accepted; `source_type` without `source_id` is refused; `type 'client'` with `source_type 'approvisionnement'` is refused; two credits for the same vente refused;
  - a credit created after the migration gets `id > seq`.
- [ ] **Step 2: Run** — FAIL (no migration 4).
- [ ] **Step 3: Implement** the migration (`foreignKeysOff: true`):

```sql
CREATE TABLE credits_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('client', 'fournisseur')),
  contrepartie_nom TEXT NOT NULL CHECK (length(trim(contrepartie_nom)) > 0),
  client_id INTEGER REFERENCES clients (id),
  fournisseur_id INTEGER REFERENCES fournisseurs (id),
  source_type TEXT CHECK (source_type IN ('vente', 'approvisionnement')),
  source_id INTEGER,
  motif TEXT,
  montant_total_millimes INTEGER NOT NULL CHECK (typeof(montant_total_millimes) = 'integer' AND montant_total_millimes > 0),
  montant_paye_millimes INTEGER NOT NULL DEFAULT 0 CHECK (typeof(montant_paye_millimes) = 'integer'),
  date_creation TEXT NOT NULL CHECK (date_creation GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  date_echeance TEXT CHECK (date_echeance IS NULL OR date_echeance GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  statut TEXT NOT NULL CHECK (statut IN ('ouvert', 'partiel', 'solde')),
  created_at TEXT NOT NULL,
  CHECK (montant_paye_millimes BETWEEN 0 AND montant_total_millimes),
  CHECK ((source_type IS NULL) = (source_id IS NULL)),
  CHECK (source_type IS NULL OR (type = 'client') = (source_type = 'vente')),
  CHECK (statut = CASE
    WHEN montant_paye_millimes = 0 THEN 'ouvert'
    WHEN montant_paye_millimes = montant_total_millimes THEN 'solde'
    ELSE 'partiel' END),
  UNIQUE (source_type, source_id)
);
INSERT INTO credits_new (id, type, contrepartie_nom, client_id, fournisseur_id, source_type, source_id,
                         montant_total_millimes, montant_paye_millimes, date_creation, date_echeance, statut, created_at)
  SELECT id, type, contrepartie_nom, client_id, fournisseur_id, source_type, source_id,
         montant_total_millimes, montant_paye_millimes, date_creation, date_echeance, statut, created_at
    FROM credits;
-- Keep the id counter: ids of deleted credits are never handed out again.
DELETE FROM sqlite_sequence WHERE name = 'credits_new';
INSERT INTO sqlite_sequence (name, seq) SELECT 'credits_new', seq FROM sqlite_sequence WHERE name = 'credits';
DROP TABLE credits;
ALTER TABLE credits_new RENAME TO credits;
CREATE INDEX credits_statut_echeance ON credits (statut, date_echeance);
```

  `Credit` type: nullable source fields + `motif`; `CREDIT_COLUMNS` selects `motif`.
- [ ] **Step 4: Run** `npm test` + typecheck — PASS (schema test table list unchanged).
- [ ] **Step 5: Commit** — "Rebuild the credits table so a credit can stand alone (decision R2)".

---

### Task 3: Clients and fournisseurs in one module

**Files:** Create `app/src/db/contreparties.ts`; Modify `ventes.ts`, `approvisionnement.ts`.

Move without behavior change: `Client`, `findOrCreateClient`, `listClients`, `deleteOrphanClients` (exported now), `Fournisseur`, `findOrCreateFournisseur`, `listFournisseurs`, `deleteOrphanFournisseurs`. `ventes.ts` / `approvisionnement.ts` import them and re-export the public ones (`export { findOrCreateClient, listClients, type Client } from './contreparties'`) so callers and tests stay unchanged.

- [ ] **Step 1:** Move. **Step 2:** `npm test` + typecheck — PASS unchanged. **Step 3: Commit** — "Gather clients and fournisseurs in one module for the credits".

---

### Task 4: Standalone credits, payment edits and richer reads

**Files:** Modify `app/src/db/credits.ts`; Test `app/src/db/__tests__/credits.test.ts`.

**Consumes:** `findOrCreateClient`, `findOrCreateFournisseur`, `deleteOrphanClients`, `deleteOrphanFournisseurs` (Task 3).
**Produces:**
- `interface StandaloneCreditInput { type: CreditType; nom: string; montantMillimes: number; motif: string; date: string; dateEcheance?: string | null }`
- `createStandaloneCredit(db, input): Promise<number>`; `updateStandaloneCredit(db, id, input): Promise<void>`; `deleteStandaloneCredit(db, id): Promise<void>`
- `updatePaiement(db, id, input: { date: string; montantMillimes: number; note?: string | null }): Promise<void>`
- `Credit` + `origine: string | null` (site nom for a vente, produit for a purchase), `sourceSiteId: number | null` and `sourceAppro: SourceAppro | null` (to open the sale / purchase), `nbPaiements: number`; `listCredits` orders `statut = 'solde', date_echeance IS NULL, date_echeance, date_creation, id`.
- `Paiement` unchanged.

- [ ] **Step 1: Failing tests** (new `describe('standalone credits')` using `createMigratedTestDb`):
  - creates "Karim nous doit 1 700 DT, motif avance" (type client, date, due) → `getCredit` gives `{ type: 'client', contrepartieNom: 'Karim', sourceType: null, sourceId: null, motif: 'avance', statut: 'ouvert', resteMillimes: 1_700_000, dateEcheance, origine: null, nbPaiements: 0 }`; `listClients` has Karim; a fournisseur-side one creates the fournisseur.
  - reuses an existing client typed another way ("KARIM" → same client id as the sale's "Karim").
  - refuses (DomainError, French) empty name, empty motif ("Indiquez le motif."), amount 0.
  - is repaid like any other credit: 700 → partiel, 1 000 more → solde.
  - edit: amount/motif/due/side change; refuses an amount below what is paid ("… déjà payé (1 000,000 DT)"); statut recomputed when the total changes (paid 1 000 of 1 700 → edit to 1 000 → solde); switching side moves the person from clients to fournisseurs and removes the now-orphan client.
  - delete: takes its payments, removes an orphan client, keeps a client who still has a sale; refuses linked credits in update and delete (DomainError "Ce crédit vient d'une vente : modifiez-la depuis la vente." / "… d'un achat : … depuis l'achat.").
  - `updatePaiement`: raises 300 → 500 when reste allows; refuses above reste + old amount (nothing changed); statut follows (partial → solde → partiel); refuses 0.
  - `listCredits` shows standalone ones with the rest; `includeSoldes` puts settled ones last; `origine` is the site name for a sale credit and the product for a purchase credit.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Shared `prepareStandalone(db, input)` validates (`assertIsoDate`, `assertMillimes`, `requiredText` for nom and motif, amount > 0) and resolves the person id. Create: INSERT with `source_type NULL`. Update: transaction { load; missing → DomainError "Ce crédit n'existe plus : il a été supprimé entre-temps."; linked → DomainError; amount < paid → DomainError; UPDATE all columns incl. `client_id` / `fournisseur_id` (the other one NULL) and `statut = statutCredit(total, paid)`; orphans }. Delete: transaction { linked → DomainError; DELETE payments; DELETE credit; orphans }. `updatePaiement`: transaction { load payment + credit reste; `montant > reste + old` → DomainError "Ce paiement (X) dépasse le reste à payer (Y)."; UPDATE; `recomputeCredit` }. Reads: `LEFT JOIN ventes v ON c.source_type = 'vente' AND v.id = c.source_id LEFT JOIN sites_vente s ON s.id = v.site_id LEFT JOIN approvisionnements a ON c.source_type = 'approvisionnement' AND a.id = c.source_id`, `COALESCE(s.nom, a.produit) AS origine`, `(SELECT COUNT(*) FROM paiements_credit p WHERE p.credit_id = c.id) AS nbPaiements`.
- [ ] **Step 4: Run** `npm test` + typecheck — PASS.
- [ ] **Step 5: Commit** — "Add standalone credits and let a payment be corrected".

---

### Task 5: Reminder settings

**Files:** Create `app/src/db/migrations/005_parametres.ts`, `app/src/db/parametres.ts`; Modify `migrations/index.ts`, `schema.test.ts` (table list + `parametres`); Test `app/src/db/__tests__/parametres.test.ts`.

**Produces:** `interface RappelSettings { joursAvant: number; heure: number; minute: number }`, `DEFAULT_RAPPEL_SETTINGS = { joursAvant: 3, heure: 8, minute: 0 }`, `getRappelSettings(db)`, `setRappelSettings(db, settings)`.

- [ ] **Step 1: Failing tests:** defaults when nothing stored; round trip `{ 5, 7, 30 }`; stored as `rappel_jours_avant = '5'`, `rappel_heure = '07:30'`; refuses joursAvant −1 / 31 / 1.5 and heure 24 / minute 60 (plain Error: the screen only offers valid values); a garbled stored value falls back to the default.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** (`INSERT … ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur` in one transaction). **Step 4:** `npm test` + typecheck — PASS. **Step 5: Commit** — "Store the credit reminder settings".

---

### Task 6: Pure logic — forms, texts, due dates, reminder planning

**Files:** Create `app/src/features/credits/creditForm.ts`, `paiementForm.ts`, `echeance.ts`, `rappels.ts`; Modify `messages.ts`; tests in `app/src/features/credits/__tests__/`.

**Produces:**
- `SIDES: { value: CreditType; label: string; color: string }[]` = On nous doit (client, success) / Nous devons (fournisseur, danger); `sideLabel(type)`; `nomLabel(type)` = "Client / personne" | "Fournisseur".
- `CreditFormState { type; nom; montant; motif; date; dateEcheance: string | null }`, `emptyCreditForm(date)`, `fromCredit(credit)`, `toStandaloneCreditInput(state) → { ok, input } | { ok: false, errors: { nom?, montant?, motif? } }`.
- `PaiementFormState { date; montant; note }`, `emptyPaiementForm(date)`, `fromPaiement(p)`, `toPaiementInput(state) → { ok, input: { date, montantMillimes, note } } | { ok: false, errors: { montant? } }`.
- `echeance.ts`: `joursRestants(dateEcheance, today): number` (negative when overdue); `echeanceLabel(dateEcheance, today): { text: string; retard: boolean }` — "En retard de 1 jour" / "En retard de 5 jours" / "À payer aujourd'hui" / "À payer demain" / "À payer avant le 30/09/2026 · dans 3 jours"; `totauxCredits(credits) → { onNousDoitMillimes, nousDevonsMillimes }` (reste of non-settled credits by side).
- `rappels.ts`: `interface RappelPlanifie { creditId: number; date: Date; titre: string; texte: string }`; `planifierRappels(credits: Credit[], settings: RappelSettings, now: Date): RappelPlanifie[]`; `titreRappel(credit)`: "Karim nous doit 1 700,000 DT" / "Nous devons 700,000 DT à Station Agil" (reste, not total).
- `messages.ts`: `messageSupprimerCredit(type, { montantPayeMillimes, nbPaiements })`: "Supprimer ce crédit ? Cette action est définitive." / "… Le paiement déjà reçu (X) sera aussi supprimé. …" / "Les 2 paiements déjà reçus (X) seront aussi supprimés." ("fait(s)" for Nous devons); `MESSAGE_SUPPRIMER_PAIEMENT` "Supprimer ce paiement ? Le reste à payer sera recalculé.".

- [ ] **Step 1: Failing tests** — the forms (every error at once; "Indiquez le nom de la personne." / "Indiquez le fournisseur."; "Indiquez le motif."; amounts via `readAmount`; round trip from a credit), payment form (amount required, note trimmed), `echeanceLabel` for −5, −1, 0, 1, 3 days, `totauxCredits`, and `planifierRappels` with `now = new Date(2026, 8, 27, 10, 0)` and settings `{ 3, 8, 0 }`:
  - due 2026-10-05 → 2026-10-02 08:00 local; text "À payer avant le 05/10/2026 — dans 3 jours.";
  - due 2026-09-29 (J−3 passed) → 2026-09-29 08:00, "— aujourd'hui.";
  - due 2026-09-27 (today, 08:00 passed) → none; with now 07:00 → today 08:00;
  - overdue, settled, or undated → none; `joursAvant: 0` → the due day itself;
  - hour 21:15 is honoured.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** Dates built with `new Date(y, m − 1, d − joursAvant, heure, minute)` (local, DST-safe). **Step 4:** `npm test` + typecheck — PASS. **Step 5: Commit** — "Add credit form, payment form, due-date and reminder logic".

---

### Task 7: Credit query hooks + refresh tests

**Files:** Create `app/src/features/credits/queries.ts`; Test `app/src/features/credits/__tests__/queries.test.tsx`.

**Produces:**
- `creditKeys = { all: ['credits'], list: (f) => ['credits', 'list', f], credit: (id) => ['credits', 'credit', id], ouverts: ['credits', 'ouverts'] }`, `settingsKeys = { rappels: ['parametres', 'rappels'] }`.
- `useCredits(filter: CreditFilter)`, `useCredit(id?)` (`getCredit`), `useReadCredit()` (fresh read for delete confirmations), `useOpenCredits()` (for reminders), `useRappelSettings()`, `useClientsEtFournisseurs()` → `{ clients: string[]; fournisseurs: string[] }`.
- Mutations: `useSaveStandaloneCredit()` (`{ id?, input }` → id), `useDeleteStandaloneCredit()`, `useSavePaiement()` (`{ creditId, id?, input }`), `useDeletePaiement()`, `useSaveRappelSettings()`. Credit mutations invalidate `['credits']`, `['ventes']`, `['approvisionnements']`; settings invalidate `['parametres']`.

- [ ] **Step 1: Failing tests** (harness as `features/approvisionnement/__tests__/queries.test.tsx`):
  - a payment on a sale's credit refreshes the credit (reste, statut, history), the credits list, the site's Total encaissé / Reste à crédit and the site card;
  - a payment on a purchase credit refreshes the side's Reste à payer;
  - editing then deleting a payment reopens the credit everywhere;
  - creating a standalone credit adds it to the list and its name to the client suggestions; deleting it removes both.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4:** `npm test` + typecheck — PASS; mutation-check (drop the `['ventes']` invalidation → the site-total test fails), restore. **Step 5: Commit** — "Add credit query hooks with refresh tests".

---

### Task 8: Local reminders with expo-notifications

**Files:** `npx expo install expo-notifications`; Modify `app/app.json` (plugin, notification icon/colour), `app/src/App.tsx`, `app/src/navigation/RootNavigator.tsx` (`navigationRef`); Create `app/src/features/credits/notifications.ts`, `useRappelsSync.ts`, `app/src/navigation/navigationRef.ts`; Test `app/src/features/credits/__tests__/useRappelsSync.test.tsx`.

**Produces:**
- `notifications.ts`: `configureNotifications()` (handler: banner + list + sound; Android channel `rappels-credits` "Rappels de crédits", importance high), `readPermission(): Promise<'granted' | 'undetermined' | 'denied'>` + `canAskAgain`, `requestPermission()`, `syncRappels(rappels: RappelPlanifie[]): Promise<void>` (cancel all, schedule each with `{ type: DATE, date, channelId }`, `data: { creditId }`), `onRappelOpened(callback: (creditId: number) => void): () => void` (listener + last response at cold start).
- `useRappelsSync()`: `useOpenCredits` + `useRappelSettings` → effect: `planifierRappels(credits, settings, new Date())`; if some and permission undetermined → request; if granted → `syncRappels`.
- `App.tsx`: `configureNotifications()` once, `<RappelsSync />` inside providers, `onRappelOpened((id) => navigationRef.navigate('CreditDetail', { creditId: id }))` once navigation is ready.

- [ ] **Step 1: Failing test** (mock `../notifications`): mount `useRappelsSync` on a DB with a credit due in 10 days → `syncRappels` called with one reminder at J−3 08:00; record the full payment through `useSavePaiement` → `syncRappels` called again with `[]`; permission undetermined → `requestPermission` called once before syncing; denied → no sync.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4:** `npm test` + typecheck — PASS; `npx expo-doctor`. **Step 5: Commit** — "Remind of credit due dates with local notifications".

---

### Task 9: Routes, Crédits list

**Files:** Modify `app/src/navigation/types.ts`, `RootNavigator.tsx`; Replace `app/src/features/credits/CreditsScreen.tsx`; Create `CreditRow.tsx`; stubs for `CreditDetailScreen`, `CreditFormScreen`, `PaiementFormScreen` (completed in Tasks 10–11).

- Routes: `CreditDetail: { creditId: number }` (title = name via setOptions, default "Crédit"), `CreditForm: { creditId?: number }` ("Nouveau crédit" / "Modifier le crédit"), `PaiementForm: { creditId: number; paiementId?: number }` ("Nouveau paiement" / "Modifier le paiement").
- **CreditsScreen:** header: totals card (two lines: "On nous doit" in green, "Nous devons" in red, from `totauxCredits`), `SegmentedSwitch` Tout / On nous doit / Nous devons, `Chip` "Afficher les soldés" (selected state); `FlatList` of `CreditRow`, `RefreshControl`, `EmptyState icon="handshake-outline"` "Aucun crédit en cours" (or "Aucun crédit" with soldés shown); `ScreenFooter` "Nouveau crédit" → `CreditForm {}`; row → `CreditDetail`.
- **CreditRow** (memo): left red bar when `retard`; line 1 name bold + reste (`formatDinars`); line 2 muted: side label (coloured) · origin ("Vente · Mehrine" / "Achat · Mazout") or motif; line 3 when partial "Reste X sur Y"; line 4 `echeanceLabel` (red + `alert-circle` icon when overdue) or nothing; settled: opacity .6, "Payé".

- [ ] **Step 1:** Implement. **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Show all credits, overdue ones flagged".

---

### Task 10: Credit detail and payment form

**Files:** Complete `CreditDetailScreen.tsx`, `PaiementFormScreen.tsx`.

- **CreditDetailScreen:** `useCredit(creditId)`; `RecordUnavailable` "Ce crédit n'existe plus" when gone; header pencil only when `sourceType === null`. Card: side label, "Reste à payer" large (red when overdue), rows Montant total / Déjà payé / Statut / due (`echeanceLabel`), motif ("Motif : avance") or origin line "Vente du 22/08/2026 · Mehrine" with `BigButton variant="secondary"` "Voir la vente" → `VenteForm { siteId, venteId }` (needs `siteId` → `getCredit` returns `sourceSiteId`, `sourceApproSource`) / "Voir l'achat" → `ApproForm { source, approId }`. Section "Paiements reçus" / "Paiements faits" with rows (date, montant, note) → `PaiementForm { creditId, paiementId }`; "Aucun paiement pour l'instant.". Footer "Enregistrer un paiement" unless settled.
- **PaiementFormScreen:** loads credit (+ payment when editing); line "Reste à payer : X"; `DateField` "Date"; `TextField` "Montant" decimal-pad suffix DT autoFocus on create + `Chip` "Tout le reste" (reste, or reste + old amount when editing); `TextField` "Note (facultatif)"; save → goBack; edit: "Supprimer ce paiement" → confirm → `useDeletePaiement` → goBack. Guard + leave prompt.

  (Task 4 adds `sourceSiteId: number | null` and `sourceAppro: SourceAppro | null` to `Credit` for these links.)

- [ ] **Step 1:** Implement. **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Add the credit detail with its payment history and the payment form".

---

### Task 11: Standalone credit form

**Files:** Complete `CreditFormScreen.tsx`.

- Loads `useCredit(creditId)` when editing (a linked credit → `RecordUnavailable`-style message "Ce crédit se modifie depuis sa vente / son achat." + Retour); `useClientsEtFournisseurs()`.
- Fields: `SegmentedSwitch` SIDES; `TextField nomLabel(type)` autoCapitalize words (autoFocus on create) + suggestion chips from the side's list; "Montant" DT; "Motif" placeholder "Ex. : avance, raisin, location du tracteur"; `DateField` "Date"; `OptionalDateField` "À payer avant le (facultatif)"; edit + paid: "Déjà payé : X" line; "Enregistrer" (create → `replace('CreditDetail', { creditId })`, edit → goBack); edit: "Supprimer le crédit" → fresh read → `confirmDestructive(messageSupprimerCredit(...))` → `popToTop()`. Guard + leave prompt.

- [ ] **Step 1:** Implement. **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Add the standalone credit form".

---

### Task 12: Settings card and links from sales and purchases

**Files:** Create `app/src/components/TimeField.tsx`, `app/src/features/settings/RappelsCard.tsx`; Modify `ParametresScreen.tsx`, `VenteFormScreen.tsx`, `ApproFormScreen.tsx`.

- **TimeField** `{ label; heure; minute; onChange(heure, minute) }` — box showing "08:00", opens `DateTimePicker mode="time" is24Hour`.
- **RappelsCard:** "Rappels de crédits"; text "Un rappel arrive sur le téléphone avant chaque échéance."; "Jours avant l'échéance" with − / + (52 dp) and the value ("le jour même" at 0, "1 jour", "3 jours"); `TimeField` "Heure du rappel"; permission line: granted "Notifications autorisées." / otherwise red "Les notifications sont bloquées : aucun rappel ne s'affichera." + `BigButton` "Autoriser les notifications" (request, or `Linking.openSettings()` when Android no longer asks). Saving on each change via `useSaveRappelSettings` (the sync hook reschedules).
- VenteForm / ApproForm `CreditState`: add `BigButton variant="secondary" icon="handshake-outline" label="Voir le crédit"` → `CreditDetail { creditId }`; update the "Read-only until Phase 5" comments.

- [ ] **Step 1:** Implement. **Step 2:** typecheck + tests PASS. **Step 3: Commit** — "Add the reminder settings and link sales and purchases to their credit".

---

### Task 13: Database check — 8 checks

**Files:** Modify `app/src/db/selfTest.ts`, `app/src/features/settings/useDatabaseCheck.ts`; Test `app/src/db/__tests__/selfTest.test.ts`.

- `runSelfTest` + check "Crédit hors vente payé en deux fois" (standalone 1 000 DT → 400 partiel → 600 soldé, reste 0).
- New `checkCreditsRebuild(db: Db): Promise<SelfTestCheck>` "Migration des crédits avec paiements": on a fresh database — `configureDatabase`, `migrate(MIGRATIONS.slice(0, 3))`, a credit sale with a repayment, `migrate(MIGRATIONS)`, then credit + payment intact and `foreign_key_check` empty. `useDatabaseCheck` opens a second `:memory:` database for it and appends it to `checks`.

- [ ] **Step 1: Failing test:** `runSelfTest` returns 7 checks all ok; `checkCreditsRebuild(createTestDb())` ok. **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5: Commit** — "Check standalone credits and the credits rebuild on the phone".

---

### Task 14: Docs

`ARCHITECTURE.md`: data model (`credits` final shape, `parametres`), "Resolved decisions" R8 (reminder timing and settings), R9 (On nous doit / Nous devons), R10 (Afficher les soldés), R11 (payments editable / deletable); `TASKS.md` Phase 5 items ticked except the walkthrough. Commit — "Record the Phase 5 decisions".

### Task 15: Walkthrough on the Galaxy A34

Native change → rebuild: snapshot the phone's database (`run-as … cat files/SQLite/gestion-ferme.db*`), `npx expo run:android --device SM_A346E` (installs in place), Metro in watch mode (not `CI=1`), `adb reverse`. Test data named "Test …".

- [ ] **Step 1:** Upgrade check: app opens, schema v5, his data (caisse "Vigne", site "L0", rubriques) intact.
- [ ] **Step 2:** Walkthrough: Crédits empty state → "Nouveau crédit" On nous doit "Test Karim" 1 700, motif, due date → detail; partial payment 700 → partiel, list "Reste 1 000 sur 1 700"; edit payment to 800, delete it, re-add; full payment ("Tout le reste") → soldé, gone from list, visible with "Afficher les soldés"; Nous devons "Test Agil" 500 overdue (due date in the past) → red flag "En retard de …"; notification: Paramètres N = 0, hour = now + 2 min, a credit due today → notification fires; tap → credit detail; restore 3 / 08:00; credit sale "Test site" → "Voir le crédit" → payment → site Total encaissé updated; delete a standalone credit with payments (confirmation names them) → orphan client gone (DB); database check 8/8.
- [ ] **Step 3:** Remove test data; compare every table with the snapshot (only `diagnostic_ping` grows, `credits` gains `motif`, new `parametres` table).
- [ ] **Step 4:** TASKS.md Phase 5 ticked with an on-device note. Commit — "Complete Phase 5: crédits verified on the Galaxy A34".
