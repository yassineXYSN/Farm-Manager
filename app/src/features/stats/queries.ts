import { keepPreviousData, useQuery } from '@tanstack/react-query';

import type { SourceAppro } from '../../db/approvisionnement';
import {
  getAchatsParSource,
  getAchatsStats,
  getCaisseStats,
  getCrediteurs,
  getDebiteurs,
  getResumeCaisses,
  getTotauxCredits,
  getVentesStats,
  ventesParMois,
} from '../../db/stats';
import { useDb } from '../../db/useDb';
import { todayIso } from '../../utils/dates';

// React Query over the statistics. Each key sits under the prefix of the
// module it reads, so the mutations of Phases 2–5 — which invalidate their
// whole module — refresh the statistics and the Accueil too, with nothing to
// add to them: caisses and rubriques under ['caisses'], sales under
// ['ventes'], purchases under ['approvisionnements'], and every credit total
// under ['credits'] (sales, purchases, credits and payments all invalidate it).
// Keys of what depends on the date ("en retard") carry today's date.

export const statsKeys = {
  caisse: (id: number | undefined) => ['caisses', 'stats', id] as const,
  resumeCaisses: ['caisses', 'stats', 'resume'] as const,
  ventes: ['ventes', 'stats', 'sites'] as const,
  ventesMois: (siteId: number | null) => ['ventes', 'stats', 'mois', siteId] as const,
  debiteurs: (today: string) => ['credits', 'stats', 'debiteurs', today] as const,
  crediteurs: (today: string) => ['credits', 'stats', 'crediteurs', today] as const,
  totauxCredits: (today: string) => ['credits', 'stats', 'totaux', today] as const,
  achatsSources: ['approvisionnements', 'stats', 'sources'] as const,
  achats: (source: SourceAppro | null) => ['approvisionnements', 'stats', 'detail', source] as const,
};

/** One caisse's totals, rubriques and months; absent id = no query. */
export function useCaisseStats(id: number | undefined) {
  const db = useDb();
  return useQuery({
    queryKey: statsKeys.caisse(id),
    queryFn: () => getCaisseStats(db, id as number),
    enabled: id !== undefined,
    // Switching caisse keeps the current one on screen until the next is read.
    placeholderData: keepPreviousData,
  });
}

/** Every caisse's solde and Total caisses. */
export function useResumeCaisses() {
  const db = useDb();
  return useQuery({ queryKey: statsKeys.resumeCaisses, queryFn: () => getResumeCaisses(db) });
}

export function useVentesStats() {
  const db = useDb();
  return useQuery({ queryKey: statsKeys.ventes, queryFn: () => getVentesStats(db) });
}

/** null = every site. */
export function useVentesParMois(siteId: number | null) {
  const db = useDb();
  return useQuery({
    queryKey: statsKeys.ventesMois(siteId),
    queryFn: () => ventesParMois(db, siteId),
    placeholderData: keepPreviousData,
  });
}

export function useDebiteurs() {
  const db = useDb();
  const today = todayIso();
  return useQuery({ queryKey: statsKeys.debiteurs(today), queryFn: () => getDebiteurs(db, today) });
}

export function useCrediteurs() {
  const db = useDb();
  const today = todayIso();
  return useQuery({ queryKey: statsKeys.crediteurs(today), queryFn: () => getCrediteurs(db, today) });
}

/** Créances and Dettes, as on the Crédits screen. */
export function useTotauxCredits() {
  const db = useDb();
  const today = todayIso();
  return useQuery({ queryKey: statsKeys.totauxCredits(today), queryFn: () => getTotauxCredits(db, today) });
}

export function useAchatsParSource() {
  const db = useDb();
  return useQuery({ queryKey: statsKeys.achatsSources, queryFn: () => getAchatsParSource(db) });
}

/** null = both sides. */
export function useAchatsStats(source: SourceAppro | null) {
  const db = useDb();
  return useQuery({
    queryKey: statsKeys.achats(source),
    queryFn: () => getAchatsStats(db, source),
    placeholderData: keepPreviousData,
  });
}
