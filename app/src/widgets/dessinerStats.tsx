import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import type { WidgetInfo } from 'react-native-android-widget';

import { DATABASE_NAME } from '../db/client';
import { lireChiffresFerme, type ChiffresFerme } from '../db/widgetStats';
import { WidgetStats } from './WidgetStats';

// The « Chiffres » widget reads the app's database itself: it is drawn by a
// headless task, often with the app closed. It only reads — never migrates
// (the app does, when opened) — and on any trouble it draws the calm
// « Ouvrez Firemti » card instead of failing.

const DELAI_MS = 8000;

async function lire(): Promise<ChiffresFerme | null> {
  let db: SQLiteDatabase | undefined;
  try {
    // WAL: a reader sees everything the app has committed. A connection of its own, closed when done.
    db = await openDatabaseAsync(DATABASE_NAME, { useNewConnection: true });
    await db.execAsync('PRAGMA query_only = ON; PRAGMA busy_timeout = 3000;');
    return await lireChiffresFerme(db);
  } catch (error) {
    console.warn('Widget Chiffres : base illisible', error);
    return null;
  } finally {
    await db?.closeAsync().catch(() => undefined);
  }
}

const deuxChiffres = (n: number) => String(n).padStart(2, '0');

/** The widget as it is now: for the task handler (added, resized, every 30 minutes) and for requestWidgetUpdate. */
export async function dessinerStats({ width, height }: WidgetInfo) {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const delai = new Promise<null>((resolve) => {
    minuteur = setTimeout(() => resolve(null), DELAI_MS);
  });
  const chiffres = await Promise.race([lire(), delai]).finally(() => clearTimeout(minuteur));
  const maintenant = new Date();
  const heure = `${deuxChiffres(maintenant.getHours())}:${deuxChiffres(maintenant.getMinutes())}`;
  return <WidgetStats chiffres={chiffres} heure={heure} largeur={width} hauteur={height} />;
}
