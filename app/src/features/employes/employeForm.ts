import type { EmployeInput, EmployeResume, Versement, VersementInput, TypeVersement } from '../../db/employes';
import { millimesToInput, parseDinars } from '../../utils/currency';

// The forms' state is flat strings (see utils/forms.ts): amounts stay text
// until "Enregistrer" turns them into millimes. Pure, so it is unit-tested.

// --- Employee ---

export interface EmployeFormState {
  nom: string;
  poste: string;
  telephone: string;
  /** Dinars per day, as typed. */
  salaire: string;
  actif: 'oui' | 'non';
  note: string;
}

export const emptyEmployeForm = (): EmployeFormState => ({ nom: '', poste: '', telephone: '', salaire: '', actif: 'oui', note: '' });

export const fromEmploye = (e: EmployeResume): EmployeFormState => ({
  nom: e.nom,
  poste: e.poste ?? '',
  telephone: e.telephone ?? '',
  salaire: millimesToInput(e.salaireJourMillimes),
  actif: e.actif ? 'oui' : 'non',
  note: e.note ?? '',
});

export function toEmployeInput(form: EmployeFormState): { ok: true; input: EmployeInput } | { ok: false; error: string } {
  const salaireJourMillimes = parseDinars(form.salaire);
  if (salaireJourMillimes === null || salaireJourMillimes === 0) {
    return { ok: false, error: 'Entrez le salaire d\'une journée. Ex. : 35 ou 32,500' };
  }
  return {
    ok: true,
    input: {
      nom: form.nom,
      poste: form.poste,
      telephone: form.telephone,
      salaireJourMillimes,
      actif: form.actif === 'oui',
      note: form.note,
    },
  };
}

// --- Payment ---

export interface VersementFormState {
  type: TypeVersement;
  montant: string;
  date: string;
  note: string;
  /** The caisse it is paid from (written there as a dépense), or null. */
  caisseId: number | null;
}

/** A salary payment starts at what he is owed, when he is owed anything, from the caisse he paid from last. */
export function emptyVersementForm(
  type: TypeVersement,
  date: string,
  resteMillimes: number,
  caisseId: number | null,
): VersementFormState {
  return { type, montant: type === 'salaire' && resteMillimes > 0 ? millimesToInput(resteMillimes) : '', date, note: '', caisseId };
}

export const fromVersement = (v: Versement): VersementFormState => ({
  type: v.type,
  montant: millimesToInput(v.montantMillimes),
  date: v.date,
  note: v.note ?? '',
  caisseId: v.caisseId,
});

export function toVersementInput(form: VersementFormState): { ok: true; input: VersementInput } | { ok: false; error: string } {
  const montantMillimes = parseDinars(form.montant);
  if (montantMillimes === null || montantMillimes === 0) {
    return { ok: false, error: 'Entrez un montant supérieur à zéro. Ex. : 150 ou 150,500' };
  }
  return { ok: true, input: { date: form.date, type: form.type, montantMillimes, note: form.note, caisseId: form.caisseId } };
}

// --- Words ---

/** What he is owed, said the way he would: owed, settled, or paid ahead. */
export function resteLibelle(resteMillimes: number): { libelle: string; millimes: number; ton: 'du' | 'quitte' | 'avance' } {
  if (resteMillimes > 0) {
    return { libelle: 'Reste à payer', millimes: resteMillimes, ton: 'du' };
  }
  if (resteMillimes < 0) {
    return { libelle: 'Payé en avance', millimes: -resteMillimes, ton: 'avance' };
  }
  return { libelle: 'À jour', millimes: 0, ton: 'quitte' };
}

/** '2026-10' of a day, and the month n months later or earlier. */
export const moisDe = (isoDate: string) => isoDate.slice(0, 7);

export function decalerMois(mois: string, delta: number): string {
  const [annee, m] = mois.split('-').map(Number);
  const total = annee * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}
