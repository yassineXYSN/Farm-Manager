import type { Credit } from '../../db/credits';
import type { RappelSettings } from '../../db/parametres';
import { plural } from '../../db/validate';
import { formatDinars } from '../../utils/currency';
import { daysBetween, formatDateFr, localDateTime, todayIso } from '../../utils/dates';

// Which reminders the phone should hold, worked out from the open credits
// alone: the app cancels every reminder and schedules these again after any
// change, so nothing about them is stored (spec → Scheduling).

export interface RappelPlanifie {
  creditId: number;
  date: Date;
  titre: string;
  texte: string;
}

export function titreRappel(credit: Pick<Credit, 'type' | 'contrepartieNom' | 'resteMillimes'>): string {
  const reste = formatDinars(credit.resteMillimes);
  return credit.type === 'client'
    ? `${credit.contrepartieNom} nous doit ${reste}`
    : `Nous devons ${reste} à ${credit.contrepartieNom}`;
}

function texteRappel(dateEcheance: string, jours: number): string {
  if (jours === 0) {
    return `À payer aujourd'hui (${formatDateFr(dateEcheance)}).`;
  }
  return `À payer avant le ${formatDateFr(dateEcheance)} — ${jours === 1 ? 'demain' : `dans ${jours} jours`}.`;
}

/**
 * One reminder per open credit with a due date: `joursAvant` days before, at
 * the chosen hour; if that moment has passed, on the due date at that hour;
 * none once that has passed too (the Crédits list flags it as overdue).
 */
export function planifierRappels(credits: Credit[], settings: RappelSettings, now: Date): RappelPlanifie[] {
  return credits.flatMap((credit) => {
    if (credit.statut === 'solde' || credit.dateEcheance === null) {
      return [];
    }
    const { heure, minute, joursAvant } = settings;
    const avant = localDateTime(credit.dateEcheance, heure, minute, -joursAvant);
    const leJour = localDateTime(credit.dateEcheance, heure, minute);
    const date = avant > now ? avant : leJour > now ? leJour : null;
    if (date === null) {
      return [];
    }
    return [
      {
        creditId: credit.id,
        date,
        titre: titreRappel(credit),
        texte: texteRappel(credit.dateEcheance, daysBetween(todayIso(date), credit.dateEcheance)),
      },
    ];
  });
}

/** The reminder setting in his words: "Le jour même", "1 jour avant", "3 jours avant". */
export function joursAvantLabel(joursAvant: number): string {
  if (joursAvant === 0) {
    return 'Le jour même';
  }
  return `${plural(joursAvant, 'jour')} avant`;
}
