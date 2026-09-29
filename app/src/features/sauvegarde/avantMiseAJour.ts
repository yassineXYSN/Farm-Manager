import { Platform } from 'react-native';

import appConfig from '../../../app.json';
import { creerSauvegarde, sauvegardeEnJson } from '../../db/backup';
import type { Db } from '../../db/types';
import { nomCopieAvantMiseAJour } from './fichiers';
import { ecrireSauvegarde, supprimerAnciennes } from './stockage';

/**
 * Before an update of the app changes the database's layout: a full backup,
 * in the old layout, into the backups folder. It shows in "Restaurer une
 * sauvegarde" like any other, and a restore brings it up to date with the
 * same migrations. Passed to initDatabase by App.tsx.
 */
export async function copierAvantMiseAJour(db: Db, versionActuelle: number): Promise<void> {
  const maintenant = new Date();
  const sauvegarde = await creerSauvegarde(db, {
    versionApplication: appConfig.expo.version,
    plateforme: Platform.OS,
    maintenant,
  });
  await ecrireSauvegarde(nomCopieAvantMiseAJour(versionActuelle, maintenant), sauvegardeEnJson(sauvegarde));
  supprimerAnciennes();
}
