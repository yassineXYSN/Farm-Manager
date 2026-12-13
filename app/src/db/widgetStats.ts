import { todayIso } from '../utils/dates';
import { MIGRATIONS } from './migrations';
import { getResumeCaisses, getTotauxCredits } from './stats';
import type { Db } from './types';

// The four figures of the home-screen widget « Chiffres » (src/widgets). Each
// is the function behind the same number on the Accueil, never a second
// definition: Total caisses = getResumeCaisses, On nous doit / Nous devons =
// getTotauxCredits. Only the month's dépenses is new. Read-only: the widget
// opens the database outside the app and must never write to it.

export interface ChiffresFerme {
  /** Every caisse's solde added up; negative when the project caisses outweigh what was put in. */
  totalCaissesMillimes: number;
  /** On nous doit. */
  creancesMillimes: number;
  /** Nous devons. */
  dettesMillimes: number;
  nbCreancesEnRetard: number;
  nbDettesEnRetard: number;
  /** Dépenses of the calendar month of `today`, over all caisses. */
  depensesMoisMillimes: number;
}

/**
 * The figures, or null when the database is not at the layout this version of
 * the app reads (the app has not been opened since an update: the widget never
 * migrates, it asks to open the app).
 */
export async function lireChiffresFerme(db: Db, today = todayIso()): Promise<ChiffresFerme | null> {
  const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version ?? 0;
  if (version < MIGRATIONS.length) {
    return null;
  }
  const { totalSoldeMillimes } = await getResumeCaisses(db);
  const credits = await getTotauxCredits(db, today);
  // 'YYYY-MM', the month key of the Statistiques (stats.ts → getCaisseStats).
  const mois = await db.getFirstAsync<{ total: number }>(
    'SELECT ifnull(SUM(depense_millimes), 0) AS total FROM transactions WHERE substr(date, 1, 7) = ?',
    [today.slice(0, 7)],
  );
  return {
    totalCaissesMillimes: totalSoldeMillimes,
    creancesMillimes: credits.creancesMillimes,
    dettesMillimes: credits.dettesMillimes,
    nbCreancesEnRetard: credits.nbCreancesEnRetard,
    nbDettesEnRetard: credits.nbDettesEnRetard,
    depensesMoisMillimes: mois?.total ?? 0,
  };
}
