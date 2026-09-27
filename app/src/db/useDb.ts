import { useSQLiteContext } from 'expo-sqlite';

import type { Db } from './types';

/** The open database, for passing to repository functions. */
export function useDb(): Db {
  return useSQLiteContext();
}
