import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { useDatabaseCheck } from '../useDatabaseCheck';

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));

// expo-sqlite hands back the connection already open under the same name
// (':memory:' included) unless asked for a new one (SQLiteModule.kt,
// openDatabase): this fake keeps that rule, on real SQLite.
jest.mock('expo-sqlite', () => {
  const open = new Map<string, unknown>();
  return {
    openDatabaseAsync: jest.fn(async (name: string, options?: { useNewConnection?: boolean }) => {
      if (!options?.useNewConnection && open.has(name)) {
        return open.get(name);
      }
      const db = require('../../../test-utils/createTestDb').createTestDb();
      const handle = Object.assign(db, {
        closeAsync: async () => {
          if (open.get(name) === handle) {
            open.delete(name);
          }
          db.close();
        },
      });
      if (!options?.useNewConnection) {
        open.set(name, handle);
      }
      return handle;
    }),
  };
});

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(async () => {
  mockDb = await createMigratedTestDb();
});

afterEach(() => {
  mockDb.close();
});

it('passes all 12 checks: calculations, credits rebuild, invoice reading, statistics, Excel export and backup round trip', async () => {
  const { result } = await renderHook(() => useDatabaseCheck(), { wrapper });

  let outcome: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined;
  await act(async () => {
    outcome = await result.current.mutateAsync();
  });

  expect(outcome?.checks.filter((check) => !check.ok)).toEqual([]);
  expect(outcome?.checks).toHaveLength(12);
  expect(outcome?.checks.map((check) => check.label)).toContain('Sauvegarde puis restauration');
  expect(outcome?.checks.map((check) => check.label)).toContain("Export Excel d'une caisse");
  expect(outcome?.checks.map((check) => check.label)).toContain("Statistiques d'une caisse et des crédits");
  expect(outcome?.checks.map((check) => check.label)).toContain("Lecture d'une facture type");
});
