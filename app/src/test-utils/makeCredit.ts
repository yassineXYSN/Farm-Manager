import type { Credit } from '../db/credits';

/** A standalone client credit of 1 700 DT, nothing paid, due 2026-10-05, with the given changes. */
export function makeCredit(changes: Partial<Credit> = {}): Credit {
  return {
    id: 1,
    type: 'client',
    contrepartieNom: 'Karim',
    clientId: 1,
    fournisseurId: null,
    sourceType: null,
    sourceId: null,
    motif: 'avance',
    montantTotalMillimes: 1_700_000,
    montantPayeMillimes: 0,
    resteMillimes: 1_700_000,
    dateCreation: '2026-09-01',
    dateEcheance: '2026-10-05',
    statut: 'ouvert',
    origine: null,
    sourceSiteId: null,
    sourceAppro: null,
    nbPaiements: 0,
    ...changes,
  };
}
