import { useMutation } from '@tanstack/react-query';
import { openDatabaseAsync } from 'expo-sqlite';

import { initDatabase } from '../../db/client';
import { getDatabaseInfo, runSqliteRoundTrip } from '../../db/diagnostics';
import { runSelfTest } from '../../db/selfTest';
import { useDb } from '../../db/useDb';

export function useDatabaseCheck() {
  const db = useDb();
  return useMutation({
    mutationFn: async () => {
      const roundTrip = await runSqliteRoundTrip(db);
      const info = await getDatabaseInfo(db);
      // The calculation checks run on a throwaway in-memory database, never on his data.
      const scratch = await openDatabaseAsync(':memory:');
      try {
        await initDatabase(scratch);
        return { roundTrip, info, checks: await runSelfTest(scratch) };
      } finally {
        await scratch.closeAsync();
      }
    },
  });
}
