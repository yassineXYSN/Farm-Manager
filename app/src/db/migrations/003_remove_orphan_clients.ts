import type { Migration } from '../migrate';

// Decision R7: a client exists only while a sale or a credit names them.
// Removes the ones left behind before that rule (a test client on the phone).
// The SQL is written out here, not imported: a shipped migration never changes.
export const removeOrphanClients: Migration = {
  version: 3,
  name: 'remove clients without sale or credit',
  up: (db) =>
    db.execAsync(`
      DELETE FROM clients
       WHERE NOT EXISTS (SELECT 1 FROM ventes WHERE client_id = clients.id)
         AND NOT EXISTS (SELECT 1 FROM credits WHERE client_id = clients.id);
    `),
};
