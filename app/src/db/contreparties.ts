import type { Db } from './types';
import { nowIso, requiredText } from './validate';

// The people the farm deals with: clients (who owe us) and fournisseurs (whom
// we owe), shared by the ventes, the approvisionnements and the credits.

// --- Clients ---

export interface Client {
  id: number;
  nom: string;
  telephone: string | null;
}

/**
 * Clients exist only through the sales and credits that name them (decision
 * R7): one nothing refers to any more — its last sale deleted, a typo
 * corrected — is removed, so it stops being suggested. Runs inside the
 * caller's transaction.
 */
export async function deleteOrphanClients(db: Db): Promise<void> {
  await db.runAsync(
    `DELETE FROM clients
      WHERE NOT EXISTS (SELECT 1 FROM ventes WHERE client_id = clients.id)
        AND NOT EXISTS (SELECT 1 FROM credits WHERE client_id = clients.id)`,
    [],
  );
}

/** The client with this name (any case), created if new. */
export async function findOrCreateClient(db: Db, nom: string): Promise<number> {
  const trimmed = requiredText(nom, 'Indiquez le nom du client.');
  const existing = await db.getFirstAsync<{ id: number }>('SELECT id FROM clients WHERE nom = ? COLLATE NOCASE', [
    trimmed,
  ]);
  if (existing) {
    return existing.id;
  }
  const { lastInsertRowId } = await db.runAsync('INSERT INTO clients (nom, created_at) VALUES (?, ?)', [
    trimmed,
    nowIso(),
  ]);
  return lastInsertRowId;
}

export async function listClients(db: Db): Promise<Client[]> {
  return db.getAllAsync<Client>('SELECT id, nom, telephone FROM clients ORDER BY nom COLLATE NOCASE', []);
}

// --- Fournisseurs ---

export interface Fournisseur {
  id: number;
  nom: string;
  telephone: string | null;
  adresse: string | null;
}

/**
 * Fournisseurs exist only through the purchases and credits that name them
 * (decision R7): one nothing refers to any more is removed, so a typo stops
 * being suggested. Runs inside the caller's transaction.
 */
export async function deleteOrphanFournisseurs(db: Db): Promise<void> {
  await db.runAsync(
    `DELETE FROM fournisseurs
      WHERE NOT EXISTS (SELECT 1 FROM approvisionnements WHERE fournisseur_id = fournisseurs.id)
        AND NOT EXISTS (SELECT 1 FROM credits WHERE fournisseur_id = fournisseurs.id)`,
    [],
  );
}

/** The fournisseur with this name (any case), created if new. */
export async function findOrCreateFournisseur(db: Db, nom: string): Promise<number> {
  const trimmed = requiredText(nom, 'Indiquez le nom du fournisseur.');
  const existing = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM fournisseurs WHERE nom = ? COLLATE NOCASE',
    [trimmed],
  );
  if (existing) {
    return existing.id;
  }
  const { lastInsertRowId } = await db.runAsync('INSERT INTO fournisseurs (nom, created_at) VALUES (?, ?)', [
    trimmed,
    nowIso(),
  ]);
  return lastInsertRowId;
}

export async function listFournisseurs(db: Db): Promise<Fournisseur[]> {
  return db.getAllAsync<Fournisseur>(
    'SELECT id, nom, telephone, adresse FROM fournisseurs ORDER BY nom COLLATE NOCASE',
    [],
  );
}
