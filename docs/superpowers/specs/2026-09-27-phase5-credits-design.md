# Phase 5 — Crédits unifiés: design

Approved by the son on 2026-09-27. Source requirements: `TASKS.md` → Phase 5,
`ARCHITECTURE.md` (data model: credits / paiements_credit, resolved decisions
R2, R5, R6, R7). Follows the Phase 2–4 designs for navigation, shared
components, query invalidation and testing.

## Goal

One place for "who owes us / who we owe": the client credits of the ventes,
the supplier credits of the approvisionnements, and debts that belong to
neither (a verbal debt, an advance). The farmer records payments as they come,
partial or full, sees what is overdue at a glance, and gets a reminder on the
phone before a due date.

Success = on the Galaxy A34: a standalone credit on each side, a partial then a
full payment, an overdue credit flagged, a reminder that actually fires, a
cascading delete confirmed first, the database check green, and every table
that existed before unchanged except the walkthrough's own (removed) test data.

## Decisions (all approved)

| Topic | Decision |
|---|---|
| Migration | R2 as written: `migrate.ts` gets a per-migration `foreignKeysOff` option (`PRAGMA foreign_keys = OFF` before the transaction, `PRAGMA foreign_key_check` must return nothing before commit, foreign keys back on after), then migration 4 rebuilds `credits` with nullable `source_type`/`source_id` (both or neither) and a `motif` column. |
| Reminder | At an adjustable hour (default **08:00**), **N days** before the due date (adjustable 0–30, default **3**). If that moment has passed, at the same hour on the due date; none once overdue (the list flags it). One reminder per credit. |
| Wording of the two sides | **"On nous doit"** (type client) / **"Nous devons"** (type fournisseur). The name field is "Client / personne" or "Fournisseur". |
| Settled credits | Hidden from the Crédits list by default; an **"Afficher les soldés"** chip shows them greyed, after the open ones. |
| Correcting a payment | A payment can be **edited or deleted** from the credit's history; the credit's paid amount and statut are recomputed in the same transaction. |
| Linked credits | A credit that comes from a vente / approvisionnement is edited (amount, name, due date) or deleted from that sale / purchase, as before. Its detail screen records payments and links to it. |
| Standalone credit fields | Side, name (suggestions from that side's clients / fournisseurs), montant, **motif (required)**, date (default today), optional due date. |
| Deleting a standalone credit | Cascades to its payments after a confirmation that names them (as R6); a client / fournisseur left with nothing is removed (R7). |
| Settings storage | A new `parametres` key/value table (migration 5), so the Phase 8 backup carries it. |
| Scheduling | Stateless resync: from the open credits and the settings, a pure function lists the reminders; the app cancels all its scheduled notifications and schedules those. Runs at start and whenever the credits are re-read (every sale, purchase or credit change invalidates them). No notification id stored anywhere. |
| Permission | Asked the first time a credit with a future reminder exists (wherever it was entered); Paramètres shows the state with a button to allow, or to open the phone's settings once Android stops asking. |
| Vocabulary | "Paiement" on the Crédits screens ("Enregistrer un paiement", "Paiements reçus" / "Paiements faits"), as the brief says. The existing sale / purchase confirmations keep "remboursement". |

## Data layer

### `migrate.ts`

`Migration` gains `foreignKeysOff?: boolean`. For such a migration the runner:

1. reads `PRAGMA foreign_keys` (to restore it), sets it `OFF` and reads it
   back — still on means a transaction is open, which SQLite silently ignores:
   refuse with an error rather than run the rebuild unprotected;
2. runs `up()` and the `user_version` bump in one transaction, then
   `PRAGMA foreign_key_check` inside it: any row → throw (rollback, version
   unchanged), naming the offending tables;
3. restores `foreign_keys` in a `finally`.

Why: a rebuild with foreign keys on fails at `COMMIT` when repayments exist,
even with `defer_foreign_keys` (R2 probe). A test keeps that finding.

### Migration 4 — `credits` rebuilt (`foreignKeysOff: true`)

New table, same columns and constraints except:

- `source_type TEXT CHECK (source_type IN ('vente', 'approvisionnement'))`,
  `source_id INTEGER` — both nullable;
- `CHECK ((source_type IS NULL) = (source_id IS NULL))`;
- `CHECK (source_type IS NULL OR (type = 'client') = (source_type = 'vente'))`;
- `motif TEXT` (null for linked credits);
- `UNIQUE (source_type, source_id)` kept (NULL pairs never collide).

Rows copied with their ids; the AUTOINCREMENT counter (`sqlite_sequence`)
carried over so ids of deleted credits are never reused; old table dropped,
new one renamed, `credits_statut_echeance` index recreated. The SQL is written
out in the migration (a shipped migration never changes).

### Migration 5 — `parametres`

`parametres (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)`. No rows: absent =
default. `db/parametres.ts`: `getRappelSettings(db) → { joursAvant, heure,
minute }` (3, 8, 0 by default) and `setRappelSettings(db, settings)`
(validates 0 ≤ joursAvant ≤ 30, a real hour and minute).

### `db/contreparties.ts` (moved, not new behavior)

`findOrCreateClient`, `listClients`, `deleteOrphanClients`,
`findOrCreateFournisseur`, `listFournisseurs`, `deleteOrphanFournisseurs`
move here from `ventes.ts` / `approvisionnement.ts` (which import them):
`credits.ts` needs them, and `ventes.ts` already imports `credits.ts`.

### `credits.ts`

- `Credit` gains `motif`, `sourceType`/`sourceId` become nullable, plus
  `origine: string | null` (the sale's site name or the purchase's product)
  and `nbPaiements`.
- `listCredits(db, { type?, includeSoldes? })`: settled ones last, then due
  date (undated last), date, id.
- `getCredit(db, id)` → `{ credit, paiements }` as today, with the new fields.
- `createStandaloneCredit(db, input)`, `updateStandaloneCredit(db, id, input)`
  with `StandaloneCreditInput { type, nom, montantMillimes, motif, date,
  dateEcheance? }`: name → client or fournisseur (found or created), motif
  required, amount > 0, not below what is already paid on edit, statut
  recomputed; side may change (payments follow); orphans removed.
  Refuses (DomainError) a credit linked to a sale / purchase.
- `deleteStandaloneCredit(db, id)`: payments + credit + orphans, one
  transaction; refuses a linked credit.
- `updatePaiement(db, id, { date, montantMillimes, note })`: new amount ≤
  what is still owed + the payment's old amount; recompute in the same
  transaction. `recordPaiement` / `deletePaiement` unchanged (already
  recompute in their transaction).

## Reminders

- `features/credits/rappels.ts` (pure): `planifierRappels(credits, settings,
  now) → { creditId, date, titre, texte }[]` and the texts:
  "Karim nous doit 1 700,000 DT" / "Nous devons 700,000 DT à Station Agil",
  then "À payer avant le 30/09/2026 — dans 3 jours." ("aujourd'hui",
  "demain").
- `features/credits/notifications.ts` (the only file importing
  `expo-notifications`): Android channel "Rappels de crédits", foreground
  display handler, permission read / request, `syncRappels(rappels)` (cancel
  all, schedule each with `data.creditId`), tap listener.
- `useRappelsSync()` mounted once under the providers: queries the open
  credits (`['credits', …]`) and the settings (`['parametres']`); on change
  → compute → sync (asks permission first if undetermined and at least one
  reminder is due).
- A tap on a reminder (app running or cold start) opens `CreditDetail`.
- `expo-notifications` is a native module: the dev client is rebuilt once
  (in place, his data kept).

## Screens

All text in French, same theme and components as the other modules.

1. **Crédits (tab)** — card "On nous doit" / "Nous devons" totals (reste of
   open credits); `SegmentedSwitch` Tout / On nous doit / Nous devons; chip
   "Afficher les soldés". Row: name (bold) + reste; line "On nous doit" /
   "Nous devons" · origin ("Vente · Mehrine", "Achat · Mazout") or motif;
   due line "À payer avant le 30/09/2026 · dans 3 jours" / "aujourd'hui";
   **overdue**: red side bar, alert icon, "En retard de 5 jours" in red;
   partial: "reste X sur Y"; settled: greyed, "Payé". Empty state "Aucun
   crédit en cours" / "Les ventes et achats à crédit apparaissent ici. Ajoutez
   une autre dette avec « Nouveau crédit ».". Footer "Nouveau crédit".
   Pull-to-refresh.
2. **CreditDetail** — title = name. Card: side, **Reste à payer** (large),
   Montant total, Déjà payé, statut, due date (overdue in red), motif or
   origin with "Voir la vente" / "Voir l'achat". History "Paiements reçus" /
   "Paiements faits" (date, montant, note), tap = edit. Footer "Enregistrer un
   paiement" (not when settled). Header pencil (standalone only) →
   CreditForm. "N'existe plus" state if deleted.
3. **CreditForm** (standalone, create / edit) — side switch, name + chips,
   Montant, Motif, Date, "À payer avant le (facultatif)"; edit: "Déjà payé :
   X", "Supprimer le crédit" (confirmation naming payments). Leave prompt,
   double-submit guard. Create → replaces itself with CreditDetail.
4. **PaiementForm** (create / edit) — "Reste à payer : X" line, Date (today),
   Montant + chip "Tout le reste", Note (facultatif); edit: "Supprimer ce
   paiement" (confirmation). Leave prompt, double-submit guard.
5. **Paramètres** — card "Rappels de crédits": days before (− / +, "le jour
   même" at 0), hour (time picker), permission state + button.
6. **VenteForm / ApproForm** — their read-only "Reste à payer" block gets a
   "Voir le crédit" button.

## Queries

`features/credits/queries.ts`: keys under `['credits']`; every credit
mutation (standalone CRUD, payment CRUD) invalidates `['credits']`,
`['ventes']` (Total encaissé and "Crédit en cours" include payments, client
suggestions) and `['approvisionnements']` (Reste à payer, supplier
suggestions). Settings under `['parametres']`.

## Testing

- **Migration (TDD):** runner option (fk off during, restored after,
  violation → rollback + version kept, refused inside a transaction); the
  same rebuild without the option fails (R2 finding); migration 4 on a v3
  database with sale + purchase credits and repayments: every credit and
  payment identical, `sqlite_sequence` kept, standalone insert now accepted,
  half-linked rows refused; migration 5.
- **Repository (TDD):** standalone create / edit / delete, amount not below
  paid, orphan clients / fournisseurs, linked credits refused, `updatePaiement`
  bounds and recompute, list order with soldés, origin.
- **Pure:** credit form, payment form, reminder planning (past moment → due
  day, overdue → none, settled / undated → none, texts), messages (0 / 1 / n).
- **Hooks (real SQLite):** a payment refreshes credit, list, site totals and
  purchase totals; standalone create refreshes list and suggestions; the
  reminder sync reschedules after a change (native module mocked).
- **Self-check on the phone:** 6 → 8 checks: a standalone credit paid in two
  goes, and migration 4 replayed on a scratch database holding repaid credits,
  with the phone's own SQLite.
- **Device:** walkthrough on the A34 (see the plan), database snapshot before,
  table-by-table comparison after, test data removed.

## Out of scope

Dashboard totals (Phase 7), backup of `parametres` (Phase 8 takes all
tables), a caisse entry created from a payment (open question 5), a second
reminder on the due day.
