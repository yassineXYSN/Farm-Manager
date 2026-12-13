import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  createEmploye,
  createVersement,
  deleteEmploye,
  deleteVersement,
  getDerniereCaisseVersement,
  getEmploye,
  getVersement,
  listEmployes,
  listPointagesDuJour,
  listPointagesMois,
  listVersements,
  pointerTous,
  setPointage,
  updateEmploye,
  updateVersement,
  type EmployeInput,
  type Presence,
  type VersementInput,
} from '../../db/employes';
import { useDb } from '../../db/useDb';

// React Query over the personnel repositories. Every mutation invalidates the
// whole 'employes' prefix: a local query costs next to nothing, and a stale
// "reste à payer" would be the worst bug this module could have.

export const employeKeys = {
  all: ['employes'] as const,
  list: ['employes', 'list'] as const,
  detail: (id: number) => ['employes', 'detail', id] as const,
  jour: (date: string) => ['employes', 'jour', date] as const,
  mois: (id: number, mois: string) => ['employes', 'mois', id, mois] as const,
  versements: (id: number) => ['employes', 'versements', id] as const,
  versement: (id: number | undefined) => ['employes', 'versement', id] as const,
  derniereCaisse: ['employes', 'derniereCaisse'] as const,
};

function useInvalidate() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: employeKeys.all });
}

export function useEmployes() {
  const db = useDb();
  return useQuery({ queryKey: employeKeys.list, queryFn: () => listEmployes(db) });
}

/** Absent id (an employee being created) = no query. */
export function useEmploye(id: number | undefined) {
  const db = useDb();
  return useQuery({ queryKey: employeKeys.detail(id ?? 0), queryFn: () => getEmploye(db, id as number), enabled: id !== undefined });
}

export function usePointagesJour(date: string) {
  const db = useDb();
  return useQuery({ queryKey: employeKeys.jour(date), queryFn: () => listPointagesDuJour(db, date) });
}

export function usePointagesMois(employeId: number, mois: string) {
  const db = useDb();
  return useQuery({ queryKey: employeKeys.mois(employeId, mois), queryFn: () => listPointagesMois(db, employeId, mois) });
}

export function useVersements(employeId: number) {
  const db = useDb();
  return useQuery({ queryKey: employeKeys.versements(employeId), queryFn: () => listVersements(db, employeId) });
}

export function useVersement(id: number | undefined) {
  const db = useDb();
  return useQuery({ queryKey: employeKeys.versement(id), queryFn: () => getVersement(db, id as number), enabled: id !== undefined });
}

/** The caisse the latest payment was paid from, offered again on the next one. */
export function useDerniereCaisseVersement() {
  const db = useDb();
  return useQuery({ queryKey: employeKeys.derniereCaisse, queryFn: () => getDerniereCaisseVersement(db) });
}

export function useSaveEmploye() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: number; input: EmployeInput }): Promise<number> => {
      if (id === undefined) {
        return createEmploye(db, input);
      }
      await updateEmploye(db, id, input);
      return id;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteEmploye() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: number) => deleteEmploye(db, id), onSuccess: invalidate });
}

export function useSetPointage() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ employeId, date, demi }: { employeId: number; date: string; demi: Presence }) => setPointage(db, employeId, date, demi),
    onSuccess: invalidate,
  });
}

export function usePointerTous() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (date: string) => pointerTous(db, date), onSuccess: invalidate });
}

export function useSaveVersement() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ employeId, id, input }: { employeId: number; id?: number; input: VersementInput }) => {
      if (id === undefined) {
        await createVersement(db, employeId, input);
      } else {
        await updateVersement(db, id, input);
      }
    },
    onSuccess: invalidate,
  });
}

export function useDeleteVersement() {
  const db = useDb();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: number) => deleteVersement(db, id), onSuccess: invalidate });
}
