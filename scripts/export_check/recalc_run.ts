// Run by recalc_check.sh (Node, from app/ so better-sqlite3 resolves): the
// test farm's caisses exported to Excel, plus a caisse with the awkward
// cases, written twice — as exported, and with every formula's stored value
// removed, so that LibreOffice has to compute them itself.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { writeFileSync } from 'fs';

import { createCaisse, listCaisses } from '../../app/src/db/caisses';
import { createRubrique } from '../../app/src/db/rubriques';
import { createTransaction } from '../../app/src/db/transactions';
import { createMigratedTestDb } from '../../app/src/test-utils/createMigratedTestDb';
import { remplirFerme } from '../../app/src/test-utils/fermeDeTest';
import { classeurCaisses } from '../../app/src/features/sauvegarde/excelCaisses';

async function main() {
  const [dossier] = process.argv.slice(2);
  const db = await createMigratedTestDb();
  await remplirFerme(db);

  const speciale = await createCaisse(db, { nom: 'Cas "spéciaux" / 2026', description: 'remarque : noms difficiles' });
  const etoile = await createRubrique(db, { nom: 'Ma*out "x" ~?', sens: 'depense' });
  const nombre = await createRubrique(db, { nom: '2025', sens: 'depense' });
  const accent = await createRubrique(db, { nom: 'électricité', sens: 'depense' });
  const [electricite] = await db.getAllAsync<{ id: number }>("SELECT id FROM rubriques WHERE nom = 'Électricité'", []);
  const ops: [string, number | null, number, number, string?][] = [
    ['2026-02-01', null, 5_000_000, 0, 'Amine'],
    ['2026-02-01', etoile, 0, 7_125],
    ['2026-02-02', nombre, 0, 1_000_500],
    ['2026-02-03', accent, 0, 120_000],
    ['2026-02-03', electricite.id, 0, 80_250],
    ['2026-02-04', null, 0, 0],
    ['2026-02-05', null, 0, 333],
    ['2026-02-05', etoile, 0, 1],
  ];
  for (const [date, rubriqueId, entree, depense, apporteur] of ops) {
    await createTransaction(db, speciale, {
      date,
      designation: rubriqueId === null && entree === 0 && depense === 0 ? 'ligne de mémo' : 'op',
      rubriqueId,
      entreeMillimes: entree,
      depenseMillimes: depense,
      apporteur,
    });
  }

  const ids = (await listCaisses(db)).map((caisse) => caisse.id);
  const octets = await classeurCaisses(db, ids, { aujourdhui: '2026-09-28', cree: new Date('2026-09-28T15:02:11Z') });
  writeFileSync(`${dossier}/avec.xlsx`, octets);

  const parts = unzipSync(octets);
  let formules = 0;
  for (const nom of Object.keys(parts).filter((part) => part.startsWith('xl/worksheets/'))) {
    const xml = strFromU8(parts[nom]).replace(/(<\/f>)<v>[^<]*<\/v>/g, (_, fin) => {
      formules += 1;
      return fin;
    });
    parts[nom] = strToU8(xml);
  }
  writeFileSync(`${dossier}/sans.xlsx`, zipSync(parts));
  console.log(`${ids.length} feuilles, ${formules} formules`);
  db.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
