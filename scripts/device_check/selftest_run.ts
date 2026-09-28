// Run by selftest.sh: a stand-in for the phone. Writes, into the given folder,
// what device_check.sh would pull from the Galaxy A34 — the database files as
// the app leaves them (WAL mode, the -wal not yet merged), a backup and an
// Excel file made by the app's own code — plus spoiled copies each check must
// refuse.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

import { creerSauvegarde, sauvegardeEnJson } from '../../app/src/db/backup';
import { listCaisses } from '../../app/src/db/caisses';
import { initDatabase } from '../../app/src/db/client';
import { runSqliteRoundTrip } from '../../app/src/db/diagnostics';
import { classeurCaisses } from '../../app/src/features/sauvegarde/excelCaisses';
import { createTestDb } from '../../app/src/test-utils/createTestDb';
import { remplirFerme } from '../../app/src/test-utils/fermeDeTest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

async function main() {
  const [dossier] = process.argv.slice(2);
  const telephone = join(dossier, 'telephone');
  mkdirSync(join(dossier, 'raw'), { recursive: true });
  mkdirSync(telephone, { recursive: true });

  const chemin = join(telephone, 'gestion-ferme.db');
  const db = createTestDb(chemin);
  await initDatabase(db);
  await remplirFerme(db);
  await runSqliteRoundTrip(db);
  await runSqliteRoundTrip(db);

  const sauvegarde = await creerSauvegarde(db, { versionApplication: '1.0.0', plateforme: 'android', maintenant: new Date('2026-09-28T09:15:00Z') });
  const json = sauvegardeEnJson(sauvegarde);
  writeFileSync(join(dossier, 'ferme-backup-2026-09-28.json'), json);
  const ids = (await listCaisses(db)).map((caisse) => caisse.id);
  const xlsx = await classeurCaisses(db, ids, { aujourdhui: '2026-09-28', cree: new Date('2026-09-28T09:16:00Z') });
  writeFileSync(join(dossier, 'caisses-2026-09-28.xlsx'), xlsx);

  // Pulled while the app still has the database open: the last writes are in the -wal.
  for (const suffixe of ['', '-wal', '-shm']) {
    if (existsSync(chemin + suffixe)) {
      copyFileSync(chemin + suffixe, join(dossier, 'raw', `gestion-ferme.db${suffixe}`));
    }
  }
  console.log(`raw: ${['', '-wal', '-shm'].filter((s) => existsSync(chemin + s)).map((s) => `gestion-ferme.db${s}`).join(', ')}`);

  // Spoiled copies: a changed amount after the snapshot, a changed row in the
  // backup (its contrôle fixed to match, so only the comparison with the
  // database can see it), a Solde cell the app did not write.
  await db.runAsync('UPDATE transactions SET depense_millimes = depense_millimes + 1 WHERE id = (SELECT MIN(id) FROM transactions WHERE depense_millimes > 0)', []);
  db.close();
  copyFileSync(chemin, join(dossier, 'apres-modif.db'));

  const touche = JSON.parse(json);
  const ligne = touche.tables.transactions.find((t: { designation: string }) => t.designation);
  ligne.designation += ' (modifié)';
  writeFileSync(join(dossier, 'backup-modifie.json'), sauvegardeEnJson(touche));

  const parts = unzipSync(xlsx);
  parts['xl/worksheets/sheet1.xml'] = strToU8(strFromU8(parts['xl/worksheets/sheet1.xml']).replace(/(<c r="H9"[^>]*><f>[^<]*<\/f><v>)([^<]*)/, (_: string, debut: string, v: string) => `${debut}${Number(v) + 1}`));
  writeFileSync(join(dossier, 'excel-modifie.xlsx'), zipSync(parts));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
