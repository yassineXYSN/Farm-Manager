import type { Db } from './types';

/** When a credit reminder arrives: `joursAvant` days before the due date, at heure:minute. */
export interface RappelSettings {
  /** 0 = on the due date itself. */
  joursAvant: number;
  heure: number;
  minute: number;
}

export const DEFAULT_RAPPEL_SETTINGS: RappelSettings = { joursAvant: 3, heure: 8, minute: 0 };
export const MAX_JOURS_AVANT = 30;

const JOURS_AVANT = 'rappel_jours_avant';
const HEURE = 'rappel_heure';

const pad = (value: number) => value.toString().padStart(2, '0');
const isWhole = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

export async function getRappelSettings(db: Db): Promise<RappelSettings> {
  const rows = await db.getAllAsync<{ cle: string; valeur: string }>(
    'SELECT cle, valeur FROM parametres WHERE cle IN (?, ?)',
    [JOURS_AVANT, HEURE],
  );
  const stored = new Map(rows.map((row) => [row.cle, row.valeur]));
  const settings = { ...DEFAULT_RAPPEL_SETTINGS };

  const jours = stored.get(JOURS_AVANT);
  if (jours !== undefined && /^\d+$/.test(jours) && isWhole(Number(jours), 0, MAX_JOURS_AVANT)) {
    settings.joursAvant = Number(jours);
  }
  const heure = /^(\d{2}):(\d{2})$/.exec(stored.get(HEURE) ?? '');
  if (heure && isWhole(Number(heure[1]), 0, 23) && isWhole(Number(heure[2]), 0, 59)) {
    settings.heure = Number(heure[1]);
    settings.minute = Number(heure[2]);
  }
  return settings;
}

export async function setRappelSettings(db: Db, settings: RappelSettings): Promise<void> {
  // Programming errors: the screen only offers valid values.
  if (!isWhole(settings.joursAvant, 0, MAX_JOURS_AVANT)) {
    throw new Error(`joursAvant must be a whole number of days from 0 to ${MAX_JOURS_AVANT}, got ${settings.joursAvant}`);
  }
  if (!isWhole(settings.heure, 0, 23) || !isWhole(settings.minute, 0, 59)) {
    throw new Error(`not a time of day: ${settings.heure}:${settings.minute}`);
  }
  await db.withTransactionAsync(async () => {
    const upsert = 'INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur';
    await db.runAsync(upsert, [JOURS_AVANT, String(settings.joursAvant)]);
    await db.runAsync(upsert, [HEURE, `${pad(settings.heure)}:${pad(settings.minute)}`]);
  });
}
