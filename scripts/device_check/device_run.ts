// Run by device_check.sh (Node, from app/ so better-sqlite3 resolves): the
// computer's half of the on-device checks of Phases 6-9. Each command reads a
// copy of the phone's database pulled over adb (never the phone itself) and
// prints what it compared; the exit code is 1 when something differs.
//
//   consolidate <raw-dir> <out.db>   the pulled db + -wal + -shm → one file
//   compare <before.db> <after.db>   every table, row by row (by rowid)
//   stats <db> [YYYY-MM-DD]          the numbers of the Accueil and Statistiques,
//                                    by the app's functions and by separate SQL
//   backup <backup.json> <db>        the file against the database, then restored
//                                    into a fresh install and into the same database
//   excel <file.xlsx> <db> <dir>     the phone's workbook against the database;
//                                    writes <dir>/sans.xlsx for LibreOffice
import Database from 'better-sqlite3';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

import { getSourceTotals } from '../../app/src/db/approvisionnement';
import { lireJsonSauvegarde, remplacerDonnees, verifierSauvegarde, type Sauvegarde } from '../../app/src/db/backup';
import { listCaisses } from '../../app/src/db/caisses';
import { configureDatabase, initDatabase } from '../../app/src/db/client';
import {
  getAchatsStats,
  getCaisseStats,
  getCrediteurs,
  getDebiteurs,
  getResumeCaisses,
  getTotauxCredits,
  getVentesStats,
  ventesParMois,
} from '../../app/src/db/stats';
import type { Db } from '../../app/src/db/types';
import { classeurCaisses } from '../../app/src/features/sauvegarde/excelCaisses';
import { createTestDb } from '../../app/src/test-utils/createTestDb';
import { formatDinars, millimesEnDecimal } from '../../app/src/utils/currency';
import { nomsFeuilles } from '../../app/src/utils/xlsx';

type Ligne = Record<string, unknown>;

/** The database check's own log: grows with every "Vérifier la base de données". */
const JOURNAL = 'diagnostic_ping';

let ecarts = 0;
function ecart(message: string) {
  ecarts += 1;
  console.log(`  ✗ ${message}`);
}
const ok = (message: string) => console.log(`  ✓ ${message}`);
const titre = (texte: string) => console.log(`\n${texte}`);
const dt = (millimes: number) => formatDinars(millimes).replace(/ /g, ' ');

function ouvrir(chemin: string) {
  if (!existsSync(chemin)) {
    throw new Error(`${chemin}: no such file`);
  }
  return new Database(chemin, { readonly: true, fileMustExist: true });
}

/** Every table but SQLite's own, in name order. */
function tables(db: Database.Database): string[] {
  return (
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as {
      name: string;
    }[]
  ).map((row) => row.name);
}

const lignes = (db: Database.Database, table: string) =>
  db.prepare(`SELECT rowid AS "__rowid", * FROM "${table}" ORDER BY rowid`).all() as Ligne[];

const sequences = (db: Database.Database): Record<string, number> => {
  const existe = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_sequence'").get();
  return existe
    ? Object.fromEntries((db.prepare('SELECT name, seq FROM sqlite_sequence').all() as { name: string; seq: number }[]).map((r) => [r.name, r.seq]))
    : {};
};

/** A row as text with its keys sorted, so column order never matters. */
const texte = (ligne: Ligne) => JSON.stringify(Object.fromEntries(Object.entries(ligne).sort(([a], [b]) => a.localeCompare(b))));

// --- consolidate ---

function consolidate(dossier: string, sortie: string) {
  const source = join(dossier, 'gestion-ferme.db');
  // Opening reads the -wal beside it; VACUUM INTO writes one self-contained file.
  const db = new Database(source, { fileMustExist: true });
  const version = db.pragma('user_version', { simple: true });
  db.exec(`VACUUM INTO '${sortie.replace(/'/g, "''")}'`);
  db.close();
  const copie = ouvrir(sortie);
  const compte = tables(copie).map((table) => `${table} ${(copie.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number }).n}`);
  copie.close();
  console.log(`${sortie}: schema v${version}; ${compte.join(', ')}`);
}

// --- compare ---

function compare(avantChemin: string, apresChemin: string) {
  const avant = ouvrir(avantChemin);
  const apres = ouvrir(apresChemin);
  titre(`${avantChemin} → ${apresChemin}`);

  const va = avant.pragma('user_version', { simple: true });
  const vb = apres.pragma('user_version', { simple: true });
  if (va === vb) ok(`schema v${va} both`);
  else console.log(`  • schema v${va} → v${vb} (a migration ran)`);

  const noms = [...new Set([...tables(avant), ...tables(apres)])].sort();
  for (const table of noms) {
    const a = tables(avant).includes(table) ? lignes(avant, table) : null;
    const b = tables(apres).includes(table) ? lignes(apres, table) : null;
    if (!a || !b) {
      (table === JOURNAL ? (m: string) => console.log(`  • ${m}`) : ecart)(`${table}: ${a ? 'removed' : 'added'}`);
      continue;
    }
    const parId = (rows: Ligne[]) => new Map(rows.map((row) => [row.__rowid as number, texte(row)]));
    const ma = parId(a);
    const mb = parId(b);
    const ajoutees = [...mb.keys()].filter((id) => !ma.has(id));
    const supprimees = [...ma.keys()].filter((id) => !mb.has(id));
    const changees = [...ma.keys()].filter((id) => mb.has(id) && ma.get(id) !== mb.get(id));
    if (ajoutees.length + supprimees.length + changees.length === 0) {
      ok(`${table}: ${a.length} rows, identical`);
    } else if (table === JOURNAL && supprimees.length === 0 && changees.length === 0) {
      console.log(`  • ${table}: +${ajoutees.length} (the database checks run in between)`);
    } else {
      const liste = (ids: number[]) => (ids.length > 8 ? `${ids.slice(0, 8).join(', ')}…` : ids.join(', '));
      ecart(
        `${table}: ${a.length} → ${b.length} rows` +
          (ajoutees.length ? `; added rowid ${liste(ajoutees)}` : '') +
          (supprimees.length ? `; removed rowid ${liste(supprimees)}` : '') +
          (changees.length ? `; changed rowid ${liste(changees)}` : ''),
      );
      for (const id of changees.slice(0, 3)) {
        console.log(`      before ${ma.get(id)}\n      after  ${mb.get(id)}`);
      }
    }
  }

  const sa = sequences(avant);
  const sb = sequences(apres);
  const bouges = [...new Set([...Object.keys(sa), ...Object.keys(sb)])]
    .filter((table) => table !== JOURNAL && sa[table] !== sb[table])
    .map((table) => `${table} ${sa[table] ?? '-'} → ${sb[table] ?? '-'}`);
  if (bouges.length === 0) ok('AUTOINCREMENT counters unchanged (diagnostic_ping aside)');
  else console.log(`  • AUTOINCREMENT counters moved: ${bouges.join(', ')} (expected when test entries were added then deleted)`);
}

// --- stats ---

interface Comparaison {
  ecran: string;
  app: unknown;
  sql: unknown;
  affiche?: string;
}

function verifier(liste: Comparaison[]) {
  for (const { ecran, app, sql, affiche } of liste) {
    if (JSON.stringify(app) === JSON.stringify(sql)) ok(`${ecran}: ${affiche ?? JSON.stringify(app)}`);
    else ecart(`${ecran}: app ${JSON.stringify(app)} ≠ SQL ${JSON.stringify(sql)}`);
  }
}

async function stats(chemin: string, aujourdhui: string) {
  const brut = ouvrir(chemin);
  const db = createTestDb(chemin, { readonly: true, fileMustExist: true });
  const tous = <T>(sql: string, ...params: unknown[]) => brut.prepare(sql).all(...params) as T[];
  const un = <T>(sql: string, ...params: unknown[]) => brut.prepare(sql).get(...params) as T;
  console.log(`Numbers of ${chemin} as the phone should show them, on ${aujourdhui}.`);
  console.log('Each line: the app\'s own function = a separate SQL query; compare the amount with the screen.');

  // What the credits are worth, from the payments themselves (not the stored montant_paye).
  const reste = `(c.montant_total_millimes - ifnull((SELECT SUM(p.montant_millimes) FROM paiements_credit p WHERE p.credit_id = c.id), 0))`;
  const ouvert = `${reste} > 0`;

  titre('Consistency of the stored credit columns');
  const faux = tous<{ id: number }>(
    `SELECT c.id FROM credits c
      WHERE c.montant_paye_millimes != ifnull((SELECT SUM(p.montant_millimes) FROM paiements_credit p WHERE p.credit_id = c.id), 0)
         OR c.statut != CASE WHEN ${reste} <= 0 THEN 'solde' WHEN ${reste} < c.montant_total_millimes THEN 'partiel' ELSE 'ouvert' END`,
  );
  if (faux.length === 0) ok('every credit: montant_paye = its payments, statut = what they leave');
  else ecart(`credits whose montant_paye or statut disagree with their payments: ${faux.map((r) => r.id).join(', ')}`);
  const liees = tous<{ id: number }>(
    `SELECT v.id FROM ventes v LEFT JOIN credits c ON c.source_type = 'vente' AND c.source_id = v.id
      WHERE ifnull(c.montant_total_millimes, 0) != v.montant_credit_millimes
     UNION ALL
     SELECT -a.id FROM approvisionnements a LEFT JOIN credits c ON c.source_type = 'approvisionnement' AND c.source_id = a.id
      WHERE ifnull(c.montant_total_millimes, 0) != a.montant_credit_millimes`,
  );
  if (liees.length === 0) ok('every vente and achat à crédit has its credit, of the same amount');
  else ecart(`ventes (id) / achats (-id) whose credit does not match: ${liees.map((r) => r.id).join(', ')}`);
  const orphelins = tous<{ nom: string }>(
    `SELECT nom FROM clients cl WHERE NOT EXISTS (SELECT 1 FROM ventes WHERE client_id = cl.id) AND NOT EXISTS (SELECT 1 FROM credits WHERE client_id = cl.id)
     UNION ALL
     SELECT nom FROM fournisseurs f WHERE NOT EXISTS (SELECT 1 FROM approvisionnements WHERE fournisseur_id = f.id) AND NOT EXISTS (SELECT 1 FROM credits WHERE fournisseur_id = f.id)`,
  );
  if (orphelins.length === 0) ok('no client or fournisseur left without an entry (R7)');
  else ecart(`clients / fournisseurs with nothing left (R7): ${orphelins.map((r) => r.nom).join(', ')}`);

  // --- Caisses ---
  const resume = await getResumeCaisses(db);
  const caissesSql = tous<{ id: number; nom: string; e: number; d: number; n: number }>(
    `SELECT c.id, c.nom, (SELECT ifnull(SUM(entree_millimes), 0) FROM transactions WHERE caisse_id = c.id) AS e,
            (SELECT ifnull(SUM(depense_millimes), 0) FROM transactions WHERE caisse_id = c.id) AS d,
            (SELECT COUNT(*) FROM transactions WHERE caisse_id = c.id) AS n
       FROM caisses c ORDER BY c.id`,
  );
  titre('Accueil → Caisses, and the Caisses tab');
  verifier(
    caissesSql.map((c) => {
      const app = resume.caisses.find((x) => x.id === c.id);
      return {
        ecran: `« ${c.nom} » solde · entrées · dépenses · opérations`,
        app: app && [app.soldeMillimes, app.totalEntreesMillimes, app.totalDepensesMillimes, app.nbOperations],
        sql: [c.e - c.d, c.e, c.d, c.n],
        affiche: `${dt(c.e - c.d)} · ${dt(c.e)} · ${dt(c.d)} · ${c.n}`,
      };
    }),
  );
  const totalCaisses = caissesSql.reduce((s, c) => s + c.e - c.d, 0);
  verifier([{ ecran: 'Total caisses', app: resume.totalSoldeMillimes, sql: totalCaisses, affiche: dt(totalCaisses) }]);

  for (const c of caissesSql) {
    const s = await getCaisseStats(db, c.id);
    titre(`Statistiques → Caisses → « ${c.nom} »`);
    const parRubrique = tous<{ nom: string | null; total: number; nb: number }>(
      `SELECT (SELECT nom FROM rubriques WHERE id = t.rubrique_id) AS nom, SUM(depense_millimes) AS total, COUNT(*) AS nb
         FROM transactions t WHERE caisse_id = ? AND depense_millimes > 0 GROUP BY rubrique_id ORDER BY total DESC, nom`,
      c.id,
    );
    const lignesApp = [...(s?.rubriques.lignes ?? [])].map((l) => [l.nom, l.totalMillimes, l.nb]);
    const autres = s?.rubriques.autres;
    const sqlGardees = parRubrique.slice(0, lignesApp.length).map((r) => [r.nom, r.total, r.nb]);
    const sqlAutres = parRubrique.slice(lignesApp.length);
    verifier([
      {
        ecran: 'Dépenses par rubrique (shown rows)',
        app: lignesApp,
        sql: sqlGardees,
        affiche: lignesApp.map(([nom, total]) => `${nom ?? 'Sans rubrique'} ${dt(total as number)}`).join(' · ') || 'none',
      },
      {
        ecran: 'Dépenses par rubrique (Autres)',
        app: autres ? [autres.nbLignes, autres.totalMillimes] : null,
        sql: sqlAutres.length ? [sqlAutres.length, sqlAutres.reduce((t, r) => t + r.total, 0)] : null,
      },
    ]);
    const moisSql = tous<{ mois: string; e: number; d: number }>(
      `SELECT substr(date, 1, 7) AS mois, SUM(entree_millimes) AS e, SUM(depense_millimes) AS d FROM transactions WHERE caisse_id = ? GROUP BY 1 ORDER BY 1`,
      c.id,
    );
    const moisApp = (s?.mois ?? []).filter((m) => m.entreesMillimes !== 0 || m.depensesMillimes !== 0 || moisSql.some((x) => x.mois === m.mois));
    verifier([
      {
        ecran: 'Par mois (months with entries)',
        app: moisApp.map((m) => [m.mois, m.entreesMillimes, m.depensesMillimes]),
        sql: moisSql.map((m) => [m.mois, m.e, m.d]),
        affiche: moisSql.map((m) => `${m.mois} +${dt(m.e)} −${dt(m.d)}`).join(' · ') || 'none',
      },
    ]);
  }

  // --- Ventes ---
  const ventes = await getVentesStats(db);
  const sitesSql = tous<{ id: number; nom: string; ventes: number; encaisse: number; reste: number; n: number }>(
    `SELECT s.id, s.nom,
            (SELECT ifnull(SUM(montant_millimes), 0) FROM ventes WHERE site_id = s.id) AS ventes,
            (SELECT ifnull(SUM(montant_millimes - montant_credit_millimes), 0) FROM ventes WHERE site_id = s.id)
              + (SELECT ifnull(SUM(p.montant_millimes), 0) FROM ventes v
                   JOIN credits c ON c.source_type = 'vente' AND c.source_id = v.id
                   JOIN paiements_credit p ON p.credit_id = c.id WHERE v.site_id = s.id) AS encaisse,
            (SELECT ifnull(SUM(${reste}), 0) FROM ventes v JOIN credits c ON c.source_type = 'vente' AND c.source_id = v.id WHERE v.site_id = s.id) AS reste,
            (SELECT COUNT(*) FROM ventes WHERE site_id = s.id) AS n
       FROM sites_vente s ORDER BY s.id`,
  );
  titre('Ventes: each site (the site screen, Statistiques → Ventes → Par site)');
  verifier(
    sitesSql.map((site) => {
      const app = ventes.sites.find((x) => x.id === site.id);
      return {
        ecran: `« ${site.nom} » Total ventes · Total encaissé · Reste à crédit · ventes`,
        app: app && [app.totalVentesMillimes, app.totalEncaisseMillimes, app.resteACreditMillimes, app.nbVentes],
        sql: [site.ventes, site.encaisse, site.reste, site.n],
        affiche: `${dt(site.ventes)} · ${dt(site.encaisse)} · ${dt(site.reste)} · ${site.n}`,
      };
    }),
  );
  const somme = (pick: (s: (typeof sitesSql)[number]) => number) => sitesSql.reduce((t, s) => t + pick(s), 0);
  verifier([
    {
      ecran: 'Accueil → Ventes: Total ventes · Total encaissé',
      app: [ventes.total.totalVentesMillimes, ventes.total.totalEncaisseMillimes],
      sql: [somme((s) => s.ventes), somme((s) => s.encaisse)],
      affiche: `${dt(somme((s) => s.ventes))} · ${dt(somme((s) => s.encaisse))}`,
    },
  ]);
  const vmApp = (await ventesParMois(db, null)).filter((m) => m.montantMillimes !== 0);
  const vmSql = tous<{ mois: string; m: number }>(
    'SELECT substr(date, 1, 7) AS mois, SUM(montant_millimes) AS m FROM ventes GROUP BY 1 HAVING m != 0 ORDER BY 1',
  );
  verifier([
    {
      ecran: 'Ventes par mois, tous les sites',
      app: vmApp.map((m) => [m.mois, m.montantMillimes]),
      sql: vmSql.map((m) => [m.mois, m.m]),
      affiche: vmSql.map((m) => `${m.mois} ${dt(m.m)}`).join(' · ') || 'none',
    },
  ]);

  // --- Crédits ---
  const totaux = await getTotauxCredits(db, aujourdhui);
  const cote = (type: string) =>
    un<{ total: number; n: number; retard: number }>(
      `SELECT ifnull(SUM(${reste}), 0) AS total, COUNT(*) AS n, ifnull(SUM(c.date_echeance IS NOT NULL AND c.date_echeance < ?), 0) AS retard
         FROM credits c WHERE c.type = ? AND ${ouvert}`,
      aujourdhui,
      type,
    );
  const client = cote('client');
  const fournisseur = cote('fournisseur');
  titre('Accueil → Crédits, the Crédits tab totals');
  verifier([
    {
      ecran: 'Créances · On nous doit (total, crédits, en retard)',
      app: [totaux.creancesMillimes, totaux.nbCreances, totaux.nbCreancesEnRetard],
      sql: [client.total, client.n, client.retard],
      affiche: `${dt(client.total)}, ${client.n} crédit(s), ${client.retard} en retard`,
    },
    {
      ecran: 'Dettes · Nous devons (total, crédits, en retard)',
      app: [totaux.dettesMillimes, totaux.nbDettes, totaux.nbDettesEnRetard],
      sql: [fournisseur.total, fournisseur.n, fournisseur.retard],
      affiche: `${dt(fournisseur.total)}, ${fournisseur.n} crédit(s), ${fournisseur.retard} en retard`,
    },
  ]);
  const parPersonne = (type: string) =>
    tous<{ nom: string; total: number }>(
      `SELECT ${type === 'client' ? '(SELECT nom FROM clients WHERE id = c.client_id)' : '(SELECT nom FROM fournisseurs WHERE id = c.fournisseur_id)'} AS nom,
              SUM(${reste}) AS total
         FROM credits c WHERE c.type = ? AND ${ouvert} GROUP BY nom ORDER BY total DESC, nom`,
      type,
    );
  const deb = await getDebiteurs(db, aujourdhui);
  const cre = await getCrediteurs(db, aujourdhui);
  const plat = (c: typeof deb) => [...c.lignes.map((l) => [l.nom, l.totalMillimes]), ...(c.autres ? [['Autres', c.autres.totalMillimes]] : [])];
  const platSql = (rows: { nom: string; total: number }[], n: number) => [
    ...rows.slice(0, n).map((r) => [r.nom, r.total]),
    ...(rows.length > n ? [['Autres', rows.slice(n).reduce((t, r) => t + r.total, 0)]] : []),
  ];
  const debSql = parPersonne('client');
  const creSql = parPersonne('fournisseur');
  titre('Statistiques → Qui nous doit le plus / À qui nous devons');
  verifier([
    {
      ecran: 'Qui nous doit le plus',
      app: plat(deb),
      sql: platSql(debSql, deb.lignes.length),
      affiche: debSql.map((r) => `${r.nom} ${dt(r.total)}`).join(' · ') || 'Personne ne nous doit rien.',
    },
    {
      ecran: 'À qui nous devons',
      app: plat(cre),
      sql: platSql(creSql, cre.lignes.length),
      affiche: creSql.map((r) => `${r.nom} ${dt(r.total)}`).join(' · ') || 'Nous ne devons rien.',
    },
  ]);

  // --- Approvisionnement ---
  titre('Approvisionnement: each side (its tab, Statistiques → Appro. → Par source), Accueil → Total achats');
  const sources = [
    ['interne', 'De notre société'],
    ['externe', 'Hors société'],
  ] as const;
  let totalAchats = 0;
  for (const [source, libelle] of sources) {
    const app = await getSourceTotals(db, source);
    const sql = un<{ total: number; reste: number; n: number }>(
      `SELECT ifnull(SUM(a.valeur_millimes), 0) AS total, COUNT(*) AS n,
              ifnull(SUM((SELECT ${reste} FROM credits c WHERE c.source_type = 'approvisionnement' AND c.source_id = a.id)), 0) AS reste
         FROM approvisionnements a WHERE a.source = ?`,
      source,
    );
    totalAchats += sql.total;
    verifier([
      {
        ecran: `${libelle}: Total achats · Reste à payer · achats`,
        app: [app.totalMillimes, app.resteACreditMillimes, app.nbAchats],
        sql: [sql.total, sql.reste, sql.n],
        affiche: `${dt(sql.total)} · ${dt(sql.reste)} · ${sql.n}`,
      },
    ]);
  }
  console.log(`  = Accueil → Total achats ${dt(totalAchats)}`);
  const achats = await getAchatsStats(db, null);
  const fSql = tous<{ nom: string | null; total: number }>(
    'SELECT (SELECT nom FROM fournisseurs WHERE id = a.fournisseur_id) AS nom, SUM(valeur_millimes) AS total FROM approvisionnements a GROUP BY fournisseur_id ORDER BY total DESC',
  );
  const pSql = tous<{ nom: string; total: number }>(
    'SELECT lower(produit) AS nom, SUM(valeur_millimes) AS total FROM approvisionnements GROUP BY produit COLLATE NOCASE ORDER BY total DESC',
  );
  const tri = (rows: unknown[][]) => rows.map((r) => JSON.stringify(r)).sort();
  const complet = (c: typeof achats.fournisseurs) => [...c.lignes.map((l) => l.totalMillimes), ...(c.autres ? [c.autres.totalMillimes] : [])].reduce((t, x) => t + x, 0);
  verifier([
    {
      ecran: 'Par fournisseur (Tout): shown rows',
      app: tri(achats.fournisseurs.lignes.map((l) => [l.nom, l.totalMillimes])),
      sql: tri(fSql.filter((r) => achats.fournisseurs.lignes.some((l) => l.nom === r.nom)).map((r) => [r.nom, r.total])),
    },
    { ecran: 'Par fournisseur (Tout): all rows add up', app: complet(achats.fournisseurs), sql: totalAchats, affiche: dt(totalAchats) },
    {
      ecran: 'Par produit (Tout): shown rows, case folded',
      app: tri(achats.produits.lignes.map((l) => [(l.nom ?? '').toLowerCase(), l.totalMillimes])),
      sql: tri(pSql.filter((r) => achats.produits.lignes.some((l) => (l.nom ?? '').toLowerCase() === r.nom)).map((r) => [r.nom, r.total])),
    },
    { ecran: 'Par produit (Tout): all rows add up', app: complet(achats.produits), sql: totalAchats, affiche: dt(totalAchats) },
  ]);

  db.close();
  brut.close();
}

// --- backup ---

async function comparerBases(nom: string, attendu: Database.Database, obtenu: Db) {
  let differences = 0;
  for (const table of tables(attendu).filter((t) => t !== JOURNAL)) {
    const a = lignes(attendu, table).map(({ __rowid, ...reste }) => texte(reste));
    const b = (await obtenu.getAllAsync<Ligne>(`SELECT * FROM "${table}" ORDER BY rowid`, [])).map(texte);
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      differences += 1;
      ecart(`${nom}: table ${table} differs (${a.length} rows expected, ${b.length} read)`);
    }
  }
  const sa = sequences(attendu);
  delete sa[JOURNAL];
  const sb = Object.fromEntries(
    (await obtenu.getAllAsync<{ name: string; seq: number }>('SELECT name, seq FROM sqlite_sequence', []))
      .filter((r) => r.name !== JOURNAL)
      .map((r) => [r.name, r.seq]),
  );
  if (JSON.stringify(Object.entries(sa).sort()) !== JSON.stringify(Object.entries(sb).sort())) {
    differences += 1;
    ecart(`${nom}: AUTOINCREMENT counters ${JSON.stringify(sb)} ≠ ${JSON.stringify(sa)}`);
  }
  if (differences === 0) ok(`${nom}: every table and every counter equal to the database`);
}

async function backup(fichier: string, chemin: string) {
  const texteFichier = readFileSync(fichier, 'utf8');
  const db = ouvrir(chemin);
  titre(`${fichier} against ${chemin}`);

  let sauvegarde: Sauvegarde;
  try {
    // The app's own reading: format, versions, every row against the file's contrôle.
    sauvegarde = lireJsonSauvegarde(texteFichier);
    ok(`read by the app: format ${sauvegarde.format} v${sauvegarde.versionFormat}, schema v${sauvegarde.versionSchema}, exported ${sauvegarde.exporteLe} by ${sauvegarde.versionApplication} (${sauvegarde.plateforme})`);
  } catch (error) {
    ecart(`the app refuses it: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }

  const version = db.pragma('user_version', { simple: true });
  if (sauvegarde.versionSchema === version) ok(`versionSchema ${version} = the database's user_version`);
  else ecart(`versionSchema ${sauvegarde.versionSchema} ≠ the database's user_version ${version}`);
  if (JOURNAL in sauvegarde.tables) ecart(`${JOURNAL} is in the backup`);
  else ok(`${JOURNAL} left out`);

  const attendues = tables(db).filter((t) => t !== JOURNAL);
  const enTrop = Object.keys(sauvegarde.tables).filter((t) => !attendues.includes(t));
  if (enTrop.length) ecart(`tables in the file but not in the database: ${enTrop.join(', ')}`);
  for (const table of attendues) {
    const rows = lignes(db, table);
    const fichierRows = sauvegarde.tables[table] ?? null;
    if (!fichierRows) {
      ecart(`${table}: missing from the file`);
      continue;
    }
    const sommes: Record<string, number> = {};
    for (const colonne of Object.keys(rows[0] ?? {}).filter((c) => c.endsWith('_millimes'))) {
      sommes[colonne] = rows.reduce((t, r) => t + (r[colonne] as number), 0);
    }
    const controle = sauvegarde.controle[table];
    const memesLignes = JSON.stringify(rows.map(({ __rowid, ...r }) => texte(r))) === JSON.stringify(fichierRows.map((r) => texte(r as Ligne)));
    const memeControle = controle && controle.lignes === rows.length && Object.entries(sommes).every(([c, s]) => controle.montants[c] === s);
    if (memesLignes && memeControle) {
      ok(`${table}: ${rows.length} rows, every value equal${Object.keys(sommes).length ? `; ${Object.entries(sommes).map(([c, s]) => `Σ ${c} ${s}`).join(', ')}` : ''}`);
    } else {
      ecart(`${table}: ${memesLignes ? '' : `rows differ (${fichierRows.length} in the file, ${rows.length} in the database)`}${memeControle ? '' : ' contrôle differs'}`);
    }
  }
  const sa = sequences(db);
  delete sa[JOURNAL];
  if (JSON.stringify(Object.entries(sa).sort()) === JSON.stringify(Object.entries(sauvegarde.sequences).sort())) ok(`counters equal: ${JSON.stringify(sauvegarde.sequences)}`);
  else ecart(`counters ${JSON.stringify(sauvegarde.sequences)} ≠ the database's ${JSON.stringify(sa)}`);

  titre('Restore, as the phone does it (verifierSauvegarde on a scratch database, then remplacerDonnees)');
  const ouvrirBaseVide = async () => {
    const vide = createTestDb();
    return { db: vide, fermer: async () => vide.close() };
  };
  try {
    const verifiee = await verifierSauvegarde(sauvegarde, ouvrirBaseVide);
    ok(`checked on a scratch database: ${Object.entries(verifiee.compte).map(([t, n]) => `${t} ${n}`).join(', ')}`);

    // A fresh install: the migrations and their seeded rubriques, then the backup.
    const neuve = createTestDb();
    await initDatabase(neuve);
    await remplacerDonnees(neuve, verifiee);
    await comparerBases('fresh install + restore', db, neuve);
    neuve.close();

    // The same phone: a copy of this very database, restored over itself.
    const meme = createTestDb(db.serialize());
    await configureDatabase(meme);
    await remplacerDonnees(meme, verifiee);
    await comparerBases('same database + restore', db, meme);
    meme.close();
  } catch (error) {
    ecart(`restore failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  db.close();
}

// --- excel ---

interface CelluleLue {
  formule?: string;
  valeur?: string;
  texte?: string;
}

function lireClasseur(octets: Uint8Array) {
  const parts = unzipSync(octets);
  const chaines = [...strFromU8(parts['xl/sharedStrings.xml'] ?? strToU8('')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'),
  );
  const noms = [...strFromU8(parts['xl/workbook.xml']).matchAll(/<sheet name="([^"]*)"/g)].map((m) =>
    m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'),
  );
  const feuilles = noms.map((nom, index) => {
    const xml = strFromU8(parts[`xl/worksheets/sheet${index + 1}.xml`]);
    const cellules = new Map<string, CelluleLue>();
    for (const m of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, ref, attributs, contenu = ''] = m;
      const f = /<f>([\s\S]*?)<\/f>/.exec(contenu)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(contenu)?.[1];
      cellules.set(ref, {
        formule: f?.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'),
        valeur: v,
        texte: / t="s"/.test(attributs) && v !== undefined ? chaines[Number(v)] : undefined,
      });
    }
    return { nom, cellules };
  });
  return { parts, feuilles };
}

async function excel(fichier: string, chemin: string, dossier: string) {
  const octets = new Uint8Array(readFileSync(fichier));
  const brut = ouvrir(chemin);
  const db = createTestDb(chemin, { readonly: true, fileMustExist: true });
  const { parts, feuilles } = lireClasseur(octets);
  titre(`${fichier}: ${feuilles.length} sheet(s) — ${feuilles.map((f) => f.nom).join(', ')}`);

  const caisses = await listCaisses(db);
  const tousLesNoms = nomsFeuilles(caisses.map((c) => c.nom));
  const ids: number[] = [];
  for (const feuille of feuilles) {
    const index = tousLesNoms.indexOf(feuille.nom);
    const parTitre = caisses.find((c) => (feuille.cellules.get('B3')?.texte ?? '').startsWith(`${/\bcaisse\b/i.test(c.nom) ? c.nom : `Caisse ${c.nom}`}`.toUpperCase()));
    const caisse = index >= 0 ? caisses[index] : parTitre;
    if (!caisse) {
      ecart(`sheet « ${feuille.nom} »: no caisse of that name in the database`);
      continue;
    }
    ids.push(caisse.id);

    // Separate from the app: the rows in (date, id) order, the running sum done here.
    const ops = brut
      .prepare('SELECT date, entree_millimes AS e, depense_millimes AS d FROM transactions WHERE caisse_id = ? ORDER BY date, id')
      .all(caisse.id) as { date: string; e: number; d: number }[];
    let solde = 0;
    let problemes = 0;
    ops.forEach((op, i) => {
      const ligne = 8 + i;
      solde += op.e - op.d;
      const h = feuille.cellules.get(`H${ligne}`);
      const formule = i === 0 ? `F${ligne}-G${ligne}` : `F${ligne}-G${ligne}+H${ligne - 1}`;
      const f = feuille.cellules.get(`F${ligne}`)?.valeur;
      const g = feuille.cellules.get(`G${ligne}`)?.valeur;
      const attendus = [formule, millimesEnDecimal(solde), op.e ? millimesEnDecimal(op.e) : undefined, op.d ? millimesEnDecimal(op.d) : undefined];
      const lus = [h?.formule, h?.valeur, f, g];
      if (JSON.stringify(attendus) !== JSON.stringify(lus)) {
        problemes += 1;
        if (problemes <= 3) ecart(`« ${feuille.nom} » row ${ligne}: read ${JSON.stringify(lus)}, expected ${JSON.stringify(attendus)}`);
      }
    });
    const total = feuille.cellules.get(`H${8 + ops.length}`);
    if (problemes === 0) ok(`« ${feuille.nom} »: ${ops.length} row(s), each Solde = =F-G+H(above), value = the running solde; last ${dt(solde)}`);
    const e = ops.reduce((t, op) => t + op.e, 0);
    const d = ops.reduce((t, op) => t + op.d, 0);
    const lusTotal = [feuille.cellules.get(`F${8 + ops.length}`)?.valeur, feuille.cellules.get(`G${8 + ops.length}`)?.valeur, total?.valeur];
    if (JSON.stringify(lusTotal) === JSON.stringify([millimesEnDecimal(e), millimesEnDecimal(d), millimesEnDecimal(e - d)])) ok(`« ${feuille.nom} » Total: entrées ${dt(e)}, dépenses ${dt(d)}, solde ${dt(e - d)}`);
    else ecart(`« ${feuille.nom} » Total row reads ${JSON.stringify(lusTotal)}, expected ${JSON.stringify([e, d, e - d].map(millimesEnDecimal))}`);
  }

  // The whole file against what the app's code writes from this database today.
  const exporte = /exporté le (\d{2})\/(\d{2})\/(\d{4})/.exec(feuilles[0]?.cellules.get('E5')?.texte ?? '');
  if (exporte && ids.length === feuilles.length) {
    const aujourdhui = `${exporte[3]}-${exporte[2]}-${exporte[1]}`;
    const refait = unzipSync(await classeurCaisses(db, ids, { aujourdhui, cree: new Date() }));
    const differentes = Object.keys({ ...parts, ...refait }).filter(
      (part) => part !== 'docProps/core.xml' && (!parts[part] || !refait[part] || strFromU8(parts[part]) !== strFromU8(refait[part])),
    );
    if (differentes.length === 0) ok(`every part of the file = what the app writes from this database (exported ${aujourdhui})`);
    else ecart(`parts that differ from the app's own export of this database: ${differentes.join(', ')} (was the database changed after the export?)`);
  }

  // For LibreOffice: the same file with the formulas' stored values removed.
  const sans = { ...parts };
  for (const part of Object.keys(sans).filter((p) => p.startsWith('xl/worksheets/'))) {
    sans[part] = strToU8(strFromU8(sans[part]).replace(/(<\/f>)<v>[^<]*<\/v>/g, '$1'));
  }
  writeFileSync(join(dossier, 'avec.xlsx'), octets);
  writeFileSync(join(dossier, 'sans.xlsx'), zipSync(sans));
  db.close();
  brut.close();
}

async function main() {
  const [commande, ...args] = process.argv.slice(2);
  switch (commande) {
    case 'consolidate':
      consolidate(args[0], args[1]);
      break;
    case 'compare':
      compare(args[0], args[1]);
      break;
    case 'stats':
      await stats(args[0], args[1] ?? new Date().toLocaleDateString('sv-SE'));
      break;
    case 'backup':
      await backup(args[0], args[1]);
      break;
    case 'excel':
      await excel(args[0], args[1], args[2]);
      break;
    default:
      throw new Error(`unknown command ${commande}`);
  }
  if (ecarts > 0) {
    console.log(`\n${ecarts} difference(s).`);
    process.exit(1);
  }
  console.log('\nNo difference.');
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
