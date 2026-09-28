import { openDatabaseAsync } from 'expo-sqlite';

import type { OuvrirBaseVide } from './backup';

/**
 * A throwaway in-memory database on a connection of its own (expo-sqlite
 * would otherwise hand back an already open ':memory:'), where a backup is
 * checked before anything touches his data.
 */
export const ouvrirBaseVide: OuvrirBaseVide = async () => {
  const db = await openDatabaseAsync(':memory:', { useNewConnection: true });
  return { db, fermer: () => db.closeAsync() };
};
