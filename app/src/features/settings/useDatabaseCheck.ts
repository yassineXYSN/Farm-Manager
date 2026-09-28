import { useMutation } from '@tanstack/react-query';
import { openDatabaseAsync } from 'expo-sqlite';

import { initDatabase } from '../../db/client';
import { getDatabaseInfo, runSqliteRoundTrip } from '../../db/diagnostics';
import { checkCreditsRebuild, runSelfTest } from '../../db/selfTest';
import { useDb } from '../../db/useDb';
import { checkLectureFacture } from '../../utils/ocr/selfCheck';

export function useDatabaseCheck() {
  const db = useDb();
  return useMutation({
    mutationFn: async () => {
      const roundTrip = await runSqliteRoundTrip(db);
      const info = await getDatabaseInfo(db);
      // The calculation checks run on throwaway in-memory databases, never on his data.
      const scratch = await openDatabaseAsync(':memory:');
      // A new connection: expo-sqlite would otherwise hand back `scratch`, already migrated.
      const beforeRebuild = await openDatabaseAsync(':memory:', { useNewConnection: true });
      try {
        await initDatabase(scratch);
        const checks = await runSelfTest(scratch);
        checks.push(await checkCreditsRebuild(beforeRebuild));
        checks.push(checkLectureFacture());
        return { roundTrip, info, checks };
      } finally {
        await scratch.closeAsync();
        await beforeRebuild.closeAsync();
      }
    },
  });
}
