import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getDerniersChoix, getSuggestionsCaisse, setDerniersChoix, type DerniersChoix } from '../../db/rapide';
import { useDb } from '../../db/useDb';

export const rapideKeys = {
  derniers: ['parametres', 'rapide'] as const,
  // Under ['caisses']: any change to a caisse's entries refreshes them.
  suggestions: (caisseId: number | null, sens: 'entree' | 'depense') => ['caisses', 'suggestions', caisseId, sens] as const,
};

export function useDerniersChoix() {
  const db = useDb();
  return useQuery({ queryKey: rapideKeys.derniers, queryFn: () => getDerniersChoix(db), staleTime: 0 });
}

export function useSetDerniersChoix() {
  const db = useDb();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (choix: Partial<DerniersChoix>) => setDerniersChoix(db, choix),
    onSuccess: () => client.invalidateQueries({ queryKey: rapideKeys.derniers }),
  });
}

/** What he typed before in this caisse, for the désignation's suggestions. No caisse chosen = no query. */
export function useSuggestionsCaisse(caisseId: number | null, sens: 'entree' | 'depense') {
  const db = useDb();
  return useQuery({
    queryKey: rapideKeys.suggestions(caisseId, sens),
    // Enough to search by what he types, not just the few most typed.
    queryFn: () => getSuggestionsCaisse(db, caisseId as number, sens, 80),
    enabled: caisseId !== null,
  });
}
