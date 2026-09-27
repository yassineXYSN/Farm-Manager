import { useMutation } from '@tanstack/react-query';

import { runSqliteRoundTrip } from '../../db/diagnostics';
import { useDb } from '../../db/useDb';

export function useDatabaseCheck() {
  const db = useDb();
  return useMutation({ mutationFn: () => runSqliteRoundTrip(db) });
}
