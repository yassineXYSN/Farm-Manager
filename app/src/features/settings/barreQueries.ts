import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { DEFAULT_ONGLETS_BARRE, getOngletsBarre, setOngletsBarre, type OngletBarre } from '../../db/parametres';
import { useDb } from '../../db/useDb';
import { parametresKeys } from '../credits/queries';

/** The bar's destinations; the default until the phone has answered, so the bar never waits. */
export function useOngletsBarre(): OngletBarre[] {
  const db = useDb();
  const { data } = useQuery({ queryKey: [...parametresKeys.all, 'barre'], queryFn: () => getOngletsBarre(db) });
  return data ?? DEFAULT_ONGLETS_BARRE;
}

export function useSaveOngletsBarre() {
  const db = useDb();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (onglets: OngletBarre[]) => setOngletsBarre(db, onglets),
    onSuccess: () => client.invalidateQueries({ queryKey: parametresKeys.all }),
  });
}
