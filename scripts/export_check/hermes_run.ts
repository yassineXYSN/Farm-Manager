// Run by hermes_check.sh: the pure parts of the backup and of the Excel
// export — JSON written and read back, a caisse sheet zipped — printed one
// line each, identically under Node and Hermes (the phone's engine).
import { strFromU8, unzipSync } from 'fflate';

import { lireJsonSauvegarde, sauvegardeEnJson, type Sauvegarde } from '../../app/src/db/backup';
import { feuilleCaisse } from '../../app/src/features/sauvegarde/excelCaisses';
import { millimesEnDecimal, sommeMillimes } from '../../app/src/utils/currency';
import { serieExcel } from '../../app/src/utils/dates';
import { ecrireClasseur, nomsFeuilles } from '../../app/src/utils/xlsx';

declare const print: (line: string) => void;
const show = (value: unknown) => print(JSON.stringify(value));

const sauvegarde: Sauvegarde = {
  format: 'gestion-ferme-sauvegarde',
  versionFormat: 1,
  versionSchema: 5,
  versionApplication: '1.0.0',
  plateforme: 'android',
  exporteLe: '2026-09-28T15:02:11.000Z',
  controle: {
    caisses: { lignes: 1, montants: {} },
    transactions: { lignes: 2, montants: { entree_millimes: 1_000, depense_millimes: 1_200_500 } },
  },
  sequences: { caisses: 3, transactions: 9 },
  tables: {
    caisses: [{ id: 1, nom: 'Céréales', description: null, created_at: '2026-09-27T10:12:00.000Z' }],
    transactions: [
      { id: 1, caisse_id: 1, date: '2025-10-06', designation: 'Réparation « puits »\nligne 2 — 🚜', depense_millimes: 1_200_500, entree_millimes: 0 },
      { id: 2, caisse_id: 1, date: '2025-10-07', designation: 'chèque "sscc"', depense_millimes: 0, entree_millimes: 1_000 },
    ],
  },
};
const texte = sauvegardeEnJson(sauvegarde);
show(texte);
show(lireJsonSauvegarde(texte));
for (const abimee of [texte.replace('1200500', '1200501'), '{"format":"x"}', 'PK', texte.replace('"versionSchema": 5', '"versionSchema": 9')]) {
  try {
    lireJsonSauvegarde(abimee);
    show('accepted');
  } catch (error) {
    show((error as Error).message);
  }
}

show([0, 1, 950_000, 1_200_500, -34_845_000, -1_200_505].map(millimesEnDecimal));
show(sommeMillimes([950_000, 31_000_000, 2_770_000]));
show(['2025-10-06', '2026-09-28', '1900-03-01'].map(serieExcel));
show(nomsFeuilles(['Céréales', 'Projet 2025/2026', `${'x'.repeat(30)}🚜`, 'céréales', 'history']));

const feuille = feuilleCaisse('Céréales', {
  caisse: {
    id: 1,
    nom: 'Céréales',
    description: 'remarque : saison 2025-2026',
    totalEntreesMillimes: 40_000_000,
    totalDepensesMillimes: 33_770_000,
    soldeMillimes: 6_230_000,
    nbOperations: 3,
  },
  operations: [
    { id: 1, caisseId: 1, date: '2025-10-06', designation: 'réparation puit', rubriqueId: 1, rubriqueNom: 'Divers', entreeMillimes: 0, depenseMillimes: 950_000, apporteur: null, note: null, photoUri: null, soldeMillimes: -950_000 },
    { id: 2, caisseId: 1, date: '2025-10-07', designation: 'location', rubriqueId: 2, rubriqueNom: 'Ma*out "x"', entreeMillimes: 0, depenseMillimes: 32_820_000, apporteur: null, note: 'espèce', photoUri: null, soldeMillimes: -33_770_000 },
    { id: 3, caisseId: 1, date: '2026-01-20', designation: 'alimentation', rubriqueId: null, rubriqueNom: null, entreeMillimes: 40_000_000, depenseMillimes: 0, apporteur: 'Amine', note: null, photoUri: null, soldeMillimes: 6_230_000 },
  ],
  repartition: [
    { rubriqueId: 2, nom: 'Ma*out "x"', totalMillimes: 32_820_000, nb: 1 },
    { rubriqueId: 1, nom: 'Divers', totalMillimes: 950_000, nb: 1 },
  ],
  aujourdhui: '2026-09-28',
});
const octets = ecrireClasseur([feuille], { cree: new Date('2026-09-28T15:02:11.000Z') });
let hash = 0x811c9dc5;
for (const octet of octets) {
  hash = Math.imul(hash ^ octet, 0x01000193) >>> 0;
}
show({ taille: octets.length, fnv1a: hash.toString(16) });
const parts = unzipSync(octets);
for (const nom of Object.keys(parts).sort()) {
  show([nom, strFromU8(parts[nom])]);
}
