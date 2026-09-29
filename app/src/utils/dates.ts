// Dates are stored as 'YYYY-MM-DD' text: a day, no time — his sheets never
// record a time, and text in that shape sorts chronologically in SQL.

const pad = (value: number) => value.toString().padStart(2, '0');

export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/** Today on the phone's clock (local time, not UTC). */
export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** '2026-09-07' → '07/09/2026' */
export function formatDateFr(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

/** The day before today on the phone's clock. */
export function yesterdayIso(now = new Date()): string {
  return todayIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
}

/** '2026-09-27' → midnight of that day in local time, for the date picker. */
export function isoToLocalDate(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Whole days from one day to another: 1 for the next day, −1 for the day before. */
export function daysBetween(fromIsoDate: string, toIsoDate: string): number {
  // Counted on UTC midnights, so a clock change in between never makes a 23- or 25-hour day.
  const [from, to] = [fromIsoDate, toIsoDate].map((isoDate) => {
    const [year, month, day] = isoDate.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  });
  return Math.round((to - from) / 86_400_000);
}

/** That day at heure:minute on the phone's clock, `offsetDays` days later (or earlier when negative). */
export function localDateTime(isoDate: string, heure: number, minute: number, offsetDays = 0): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day + offsetDays, heure, minute);
}

/** 8, 0 → '08:00': a time of day on 24 hours, as the phone shows it. */
export function formatHeure(heure: number, minute: number): string {
  return `${pad(heure)}:${pad(minute)}`;
}

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** '2026-09' → 'Septembre 2026' */
export function formatMois(mois: string): string {
  const [year, month] = mois.split('-');
  return `${MOIS[Number(month) - 1]} ${year}`;
}

/** '2026-09' → 'sept.': the month alone, short enough to sit under a chart's bar. */
export function formatMoisCourt(mois: string): string {
  return MOIS_COURTS[Number(mois.split('-')[1]) - 1];
}

/** Excel's day 0 is 30/12/1899 (it counts a 29/02/1900 that never was). */
const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30);

/** '2025-10-06' → 45936: the number a spreadsheet stores for that day. */
export function serieExcel(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - EXCEL_EPOCH_UTC) / 86_400_000);
}

/** Days between Excel's 1900 and 1904 day 0s, for workbooks saved with the 1904 system. */
const DECALAGE_1904 = 1462;

/** 45936 → '2025-10-06': the day a spreadsheet date number stands for (its time of day ignored). */
export function dateDeSerieExcel(serie: number, date1904 = false): string | null {
  if (!Number.isFinite(serie) || serie < 1) {
    return null;
  }
  const jours = Math.floor(serie) + (date1904 ? DECALAGE_1904 : 0);
  const date = new Date(EXCEL_EPOCH_UTC + jours * 86_400_000);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** '06/10/2025', '6-10-25' or '2025-10-06' typed as text → '2025-10-06'; null for anything else. */
export function dateDeTexte(texte: string): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(texte.trim());
  const fr = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(texte.trim());
  const [annee, mois, jour] = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : fr
      ? [Number(fr[3].length === 2 ? `20${fr[3]}` : fr[3]), Number(fr[2]), Number(fr[1])]
      : [0, 0, 0];
  const resultat = `${annee}-${pad(mois)}-${pad(jour)}`;
  return annee > 0 && isIsoDate(resultat) ? resultat : null;
}
