import { parseDinars } from './currency';

export type AmountReading = { ok: true; millimes: number } | { ok: false; error: string };

/**
 * Reads a required, positive dinar amount typed in a form field, or says in
 * French what is wrong with it. `messages` lets a field name itself
 * ("Indiquez le montant à crédit.").
 */
export function readAmount(typed: string, messages: { missing?: string; zero?: string } = {}): AmountReading {
  const text = typed.trim();
  if (!text) {
    return { ok: false, error: messages.missing ?? 'Indiquez le montant.' };
  }
  const millimes = parseDinars(text);
  if (millimes === null) {
    return { ok: false, error: 'Montant invalide (exemple : 1 500,250).' };
  }
  if (millimes === 0) {
    return { ok: false, error: messages.zero ?? 'Le montant doit être supérieur à zéro.' };
  }
  return { ok: true, millimes };
}
