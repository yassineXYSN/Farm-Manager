import type { Credit } from '../../db/credits';
import { plural } from '../../db/validate';
import { daysBetween, formatDateFr } from '../../utils/dates';

/** When a credit is due, seen from `today`; `retard` = overdue, flagged in red. */
export function echeanceLabel(dateEcheance: string, today: string): { text: string; retard: boolean } {
  const jours = daysBetween(today, dateEcheance);
  if (jours < 0) {
    return { text: `En retard de ${plural(-jours, 'jour')}`, retard: true };
  }
  if (jours === 0) {
    return { text: "À payer aujourd'hui", retard: false };
  }
  if (jours === 1) {
    return { text: 'À payer demain', retard: false };
  }
  return { text: `À payer avant le ${formatDateFr(dateEcheance)} · dans ${jours} jours`, retard: false };
}

/** What is still owed to us and by us, over the credits given. */
export function totauxCredits(credits: Credit[]): { onNousDoitMillimes: number; nousDevonsMillimes: number } {
  return credits.reduce(
    (totaux, credit) =>
      credit.type === 'client'
        ? { ...totaux, onNousDoitMillimes: totaux.onNousDoitMillimes + credit.resteMillimes }
        : { ...totaux, nousDevonsMillimes: totaux.nousDevonsMillimes + credit.resteMillimes },
    { onNousDoitMillimes: 0, nousDevonsMillimes: 0 },
  );
}
