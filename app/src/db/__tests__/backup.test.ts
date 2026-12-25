import {
  compterDonnees,
  creerSauvegarde,
  FORMAT_SAUVEGARDE,
  lireJsonSauvegarde,
  remplacerDonnees,
  sauvegardeEnJson,
  verifierSauvegarde,
  type OuvrirBaseVide,
  type Sauvegarde,
} from '../backup';
import { createCaisse, deleteCaisse, listCaisses } from '../caisses';
import { configureDatabase } from '../client';
import { createApprovisionnement } from '../approvisionnement';
import { runSqliteRoundTrip } from '../diagnostics';
import { createEmploye, createVersement, getEmploye, setPointage } from '../employes';
import { DomainError } from '../errors';
import { migrate } from '../migrate';
import { MIGRATIONS } from '../migrations';
import { setRappelSettings } from '../parametres';
import { createMouvement, createProduit, listStock, trouverOuCreerSite } from '../stock';
import { getTotauxCredits } from '../stats';
import { createTransaction } from '../transactions';
import type { Db } from '../types';
import { getSiteTotals, listSites } from '../ventes';
import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { createTestDb } from '../../test-utils/createTestDb';
import { AUJOURDHUI, remplirFerme } from '../../test-utils/fermeDeTest';

// The Data model's tables, written out: a table added by a migration must be
// added here on purpose, after checking that the backup carries it.
const TABLES = [
  'caisses',
  'rubriques',
  'transactions',
  'sites_vente',
  'clients',
  'ventes',
  'fournisseurs',
  'approvisionnements',
  'credits',
  'paiements_credit',
  'parametres',
  'produits',
  'sites_stock',
  'mouvements_stock',
  'employes',
  'pointages',
  'versements_employe',
];

const INFOS = { versionApplication: '1.0.0', plateforme: 'android', maintenant: new Date('2026-09-28T15:02:11.000Z') };

/** Everything a restore must reproduce, read with plain SQL. */
async function contenu(db: Db) {
  const tables: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    tables[table] = await db.getAllAsync(`SELECT * FROM ${table} ORDER BY rowid`, []);
  }
  const sequences = await db.getAllAsync("SELECT name, seq FROM sqlite_sequence WHERE name != 'diagnostic_ping' ORDER BY name", []);
  return { tables, sequences };
}

const bases: TestDb[] = [];
async function nouvelleBase() {
  const db = await createMigratedTestDb();
  bases.push(db);
  return db;
}

const fermees: number[] = [];
const ouvrirBaseVide: OuvrirBaseVide = async () => {
  const db = createTestDb();
  const index = fermees.length;
  fermees.push(0);
  return {
    db,
    fermer: async () => {
      fermees[index] += 1;
      db.close();
    },
  };
};

/** A farm with something in every table and every kind of value. */
async function fermeComplete() {
  const db = await nouvelleBase();
  await remplirFerme(db);
  // A deleted caisse: the counter must stay above every id in use.
  await deleteCaisse(db, await createCaisse(db, { nom: 'Supprimée' }));
  const [cereales] = await listCaisses(db);
  await createTransaction(db, cereales.id, {
    date: '2026-01-21',
    designation: 'Réparation « puits »\nligne 2 — 🚜',
    entreeMillimes: 1_000,
    apporteur: 'Anis',
    note: 'chèque "abcd"',
    photoUri: 'file:///data/user/0/com.gestionferme.app/files/photos/1.jpg',
  });
  await createApprovisionnement(db, {
    source: 'externe',
    date: '2026-09-20',
    produit: 'Gasoil',
    quantite: 2.5,
    unite: 'L',
    valeurMillimes: 7_125,
    numBonLivraison: 'BL-0042',
    fournisseurNom: 'Station Agil',
    ocrRawText: 'STATION AGIL\nNet à payer 7,125',
  });
  await setRappelSettings(db, { joursAvant: 5, heure: 7, minute: 30 });
  // The database check's own log: never part of a backup.
  await runSqliteRoundTrip(db);
  return db;
}

async function restaurer(cible: Db, sauvegarde: Sauvegarde) {
  const verifiee = await verifierSauvegarde(sauvegarde, ouvrirBaseVide);
  await remplacerDonnees(cible, verifiee);
  return verifiee;
}

const viaJson = (sauvegarde: Sauvegarde) => lireJsonSauvegarde(sauvegardeEnJson(sauvegarde));

afterEach(() => {
  while (bases.length > 0) {
    bases.pop()?.close();
  }
});

describe('creerSauvegarde', () => {
  it('carries the 17 tables of the data model, and not the database check log', async () => {
    const db = await fermeComplete();
    const sauvegarde = await creerSauvegarde(db, INFOS);
    expect(Object.keys(sauvegarde.tables)).toEqual(expect.arrayContaining(TABLES));
    expect(Object.keys(sauvegarde.tables)).toHaveLength(TABLES.length);
    expect(sauvegarde.tables).not.toHaveProperty('diagnostic_ping');
  });

  it('lists the tables parents first, so a restore can insert them in that order', async () => {
    const sauvegarde = await creerSauvegarde(await fermeComplete(), INFOS);
    const ordre = Object.keys(sauvegarde.tables);
    const avant = (parent: string, enfant: string) => expect(ordre.indexOf(parent)).toBeLessThan(ordre.indexOf(enfant));
    avant('caisses', 'rubriques');
    avant('rubriques', 'transactions');
    avant('sites_vente', 'ventes');
    avant('clients', 'ventes');
    avant('clients', 'credits');
    avant('fournisseurs', 'approvisionnements');
    avant('fournisseurs', 'credits');
    avant('credits', 'paiements_credit');
  });

  it('holds every row and every column as stored, in rowid order', async () => {
    const db = await fermeComplete();
    const sauvegarde = await creerSauvegarde(db, INFOS);
    expect(sauvegarde.tables).toEqual((await contenu(db)).tables);
    const achat = sauvegarde.tables.approvisionnements.find((row) => row.produit === 'Gasoil');
    expect(achat).toMatchObject({ quantite: 2.5, unite: 'L', valeur_millimes: 7_125, num_bon_livraison: 'BL-0042' });
    expect(sauvegarde.tables.caisses[0]).toEqual({
      id: expect.any(Number),
      nom: 'Céréales',
      description: null,
      globale: 0,
      a_part: 0,
      groupe_id: null,
      created_at: expect.any(String),
    });
  });

  it('keeps the id counters, including ids of rows deleted since', async () => {
    const db = await fermeComplete();
    const sauvegarde = await creerSauvegarde(db, INFOS);
    const maxCaisse = Math.max(...sauvegarde.tables.caisses.map((row) => Number(row.id)));
    expect(sauvegarde.sequences.caisses).toBe(maxCaisse + 1);
    expect(sauvegarde.sequences).not.toHaveProperty('diagnostic_ping');
    expect(sauvegarde.sequences).not.toHaveProperty('parametres');
  });

  it('says what it is and which versions made it', async () => {
    const sauvegarde = await creerSauvegarde(await fermeComplete(), INFOS);
    expect(sauvegarde).toMatchObject({
      format: FORMAT_SAUVEGARDE,
      versionFormat: 1,
      versionSchema: MIGRATIONS.length,
      versionApplication: '1.0.0',
      plateforme: 'android',
      exporteLe: '2026-09-28T15:02:11.000Z',
    });
  });

  it('adds up rows and amounts per table, as SQL does', async () => {
    const db = await fermeComplete();
    const { controle } = await creerSauvegarde(db, INFOS);
    const sql = await db.getFirstAsync<Record<string, number>>(
      `SELECT (SELECT COUNT(*) FROM transactions) AS nb,
              (SELECT SUM(entree_millimes) FROM transactions) AS entrees,
              (SELECT SUM(depense_millimes) FROM transactions) AS depenses,
              (SELECT SUM(montant_paye_millimes) FROM credits) AS paye`,
      [],
    );
    expect(controle.transactions).toEqual({
      lignes: sql?.nb,
      montants: { entree_millimes: sql?.entrees, depense_millimes: sql?.depenses },
    });
    expect(controle.credits.montants.montant_paye_millimes).toBe(sql?.paye);
    expect(controle.parametres).toEqual({ lignes: 2, montants: {} });
    expect(Object.keys(controle)).toEqual(Object.keys((await creerSauvegarde(db, INFOS)).tables));
  });

  it('backs up a freshly installed app: only the default rubriques', async () => {
    const db = await nouvelleBase();
    const sauvegarde = await creerSauvegarde(db, INFOS);
    expect(sauvegarde.tables.rubriques.length).toBeGreaterThan(20);
    expect(sauvegarde.tables.transactions).toEqual([]);
    expect(sauvegarde.tables.parametres).toEqual([]);
  });
});

describe('sauvegardeEnJson / lireJsonSauvegarde', () => {
  it('reads back exactly what was written', async () => {
    const sauvegarde = await creerSauvegarde(await fermeComplete(), INFOS);
    expect(viaJson(sauvegarde)).toEqual(sauvegarde);
  });

  it('writes one row per line, readable in a text editor', async () => {
    const sauvegarde = await creerSauvegarde(await fermeComplete(), INFOS);
    const lignes = sauvegardeEnJson(sauvegarde).split('\n');
    const caisses = lignes.filter((ligne) => ligne.includes('"nom":"Céréales"') || ligne.includes('"nom":"Vignes"'));
    expect(caisses).toHaveLength(2);
    expect(lignes[1]).toBe(`  "format": "${FORMAT_SAUVEGARDE}",`);
  });

  it('accepts a file an editor saved with a byte order mark', async () => {
    const sauvegarde = await creerSauvegarde(await nouvelleBase(), INFOS);
    expect(lireJsonSauvegarde(`﻿${sauvegardeEnJson(sauvegarde)}`)).toEqual(sauvegarde);
  });

  const refuse = (texte: string, message: RegExp) => {
    let erreur: unknown;
    try {
      lireJsonSauvegarde(texte);
    } catch (error) {
      erreur = error;
    }
    expect(erreur).toBeInstanceOf(DomainError);
    expect((erreur as Error).message).toMatch(message);
  };

  it('refuses a file that is not a backup of this app', () => {
    refuse('PK\u0003\u0004 not json', /pas une sauvegarde de Firemti/);
    refuse('[1, 2]', /pas une sauvegarde de Firemti/);
    refuse('{"nom": "Vigne"}', /pas une sauvegarde de Firemti/);
    refuse('null', /pas une sauvegarde de Firemti/);
  });

  describe('a changed or damaged backup', () => {
    let sauvegarde: Sauvegarde;
    beforeEach(async () => {
      sauvegarde = await creerSauvegarde(await fermeComplete(), INFOS);
    });
    const avec = (change: (copie: any) => void) => {
      const copie = JSON.parse(JSON.stringify(sauvegarde));
      change(copie);
      return JSON.stringify(copie);
    };

    it('refuses a backup made by a newer app', () => {
      refuse(avec((s) => (s.versionFormat = 2)), /version plus récente.*Mettez l'application à jour/);
      refuse(avec((s) => (s.versionSchema = MIGRATIONS.length + 1)), /version plus récente.*Mettez l'application à jour/);
    });

    it('refuses impossible versions', () => {
      refuse(avec((s) => (s.versionSchema = 0)), /abîmée/);
      refuse(avec((s) => (s.versionSchema = '5')), /abîmée/);
      refuse(avec((s) => (s.versionFormat = 1.5)), /abîmée/);
    });

    it('refuses tables that are not lists of rows', () => {
      refuse(avec((s) => delete s.tables), /abîmée/);
      refuse(avec((s) => (s.tables.caisses = {})), /abîmée.*caisses/);
      refuse(avec((s) => (s.tables.caisses[0] = [1, 'Vigne'])), /abîmée.*caisses/);
    });

    it('refuses values the database never stores', () => {
      refuse(avec((s) => (s.tables.caisses[0].description = { texte: 'x' })), /abîmée.*caisses/);
      refuse(avec((s) => (s.tables.caisses[0].description = true)), /abîmée.*caisses/);
    });

    it('refuses rows that do not add up to the control', () => {
      refuse(avec((s) => s.tables.transactions.pop()), /abîmée.*transactions/);
      refuse(avec((s) => (s.tables.transactions[0].depense_millimes += 1)), /abîmée.*transactions/);
      refuse(avec((s) => (s.tables.transactions[0].depense_millimes = String(s.tables.transactions[0].depense_millimes))), /abîmée.*transactions/);
      refuse(avec((s) => delete s.controle), /abîmée/);
      refuse(avec((s) => delete s.controle.ventes), /abîmée.*ventes/);
      refuse(avec((s) => (s.controle.extra = { lignes: 0, montants: {} })), /abîmée.*extra/);
    });
  });
});

describe('restore (verifierSauvegarde + remplacerDonnees)', () => {
  it('puts every table and counter back into a freshly installed app', async () => {
    const source = await fermeComplete();
    const avant = await contenu(source);
    const cible = await nouvelleBase();

    await restaurer(cible, viaJson(await creerSauvegarde(source, INFOS)));

    expect(await contenu(cible)).toEqual(avant);
    expect(await listCaisses(cible)).toEqual(await listCaisses(source));
    for (const site of await listSites(source)) {
      expect(await getSiteTotals(cible, site.id)).toEqual(await getSiteTotals(source, site.id));
    }
    expect(await getTotauxCredits(cible, AUJOURDHUI)).toEqual(await getTotauxCredits(source, AUJOURDHUI));
  });

  it('puts back an entrée held by a project caisse next to a global one: the rule on new entrées (R28) is not applied to history', async () => {
    const source = await nouvelleBase();
    const globale = await createCaisse(source, { nom: 'Alimentation caisse', globale: true });
    const vigne = await createCaisse(source, { nom: 'Vigne' });
    await createTransaction(source, globale, { date: '2026-10-01', designation: 'alimentation', entreeMillimes: 9_000 });
    await source.runAsync(
      "INSERT INTO transactions (caisse_id, date, designation, entree_millimes, created_at) VALUES (?, '2026-10-02', 'ancienne entrée', 4000, '')",
      [vigne],
    );
    const cible = await nouvelleBase();

    await restaurer(cible, viaJson(await creerSauvegarde(source, INFOS)));

    expect(await contenu(cible)).toEqual(await contenu(source));
    expect((await listCaisses(cible)).map((c) => [c.nom, c.globale, c.totalEntreesMillimes])).toEqual([
      ['Alimentation caisse', true, 9_000],
      ['Vigne', false, 4_000],
    ]);
  });

  it('puts the stock and the personnel back too, with what they add up to', async () => {
    const source = await nouvelleBase();
    const produit = await createProduit(source, { nom: 'soufre', unite: 'kg' });
    const site = await trouverOuCreerSite(source, 'Mehrine');
    await createMouvement(source, { produitId: produit, siteId: site, date: '2026-10-04', sens: 'entree', quantiteMilli: 740_500 });
    await createMouvement(source, { produitId: produit, siteId: site, date: '2026-10-06', sens: 'sortie', quantiteMilli: 30_000 });
    const ali = await createEmploye(source, { nom: 'Ali', salaireJourMillimes: 35_000 });
    await setPointage(source, ali, '2026-10-05', 2);
    await setPointage(source, ali, '2026-10-06', 1);
    const vigne = await createCaisse(source, { nom: 'Vigne' });
    await createVersement(source, ali, { date: '2026-10-07', type: 'avance', montantMillimes: 20_000, caisseId: vigne });
    const cible = await nouvelleBase();

    await restaurer(cible, viaJson(await creerSauvegarde(source, INFOS)));

    expect(await contenu(cible)).toEqual(await contenu(source));
    expect(await listStock(cible)).toEqual(await listStock(source));
    expect((await listStock(cible))[0].totalMilli).toBe(710_500);
    expect(await getEmploye(cible, ali)).toMatchObject({ gagneMillimes: 52_500, verseMillimes: 20_000, resteMillimes: 32_500 });
    // The dépense written in the caisse for that payment comes back linked to it.
    expect(await listCaisses(cible)).toMatchObject([{ nom: 'Vigne', soldeMillimes: -20_000 }]);
    expect(await cible.getFirstAsync('SELECT versement_id FROM transactions', [])).toEqual({ versement_id: 1 });
  });

  it('replaces the default rubriques of a new phone: a default he deleted stays deleted', async () => {
    const source = await nouvelleBase();
    await source.runAsync("DELETE FROM rubriques WHERE nom = 'Zakat'", []);
    const cible = await nouvelleBase();
    await restaurer(cible, await creerSauvegarde(source, INFOS));
    expect(await cible.getFirstAsync("SELECT id FROM rubriques WHERE nom = 'Zakat'", [])).toBeNull();
    expect(await contenu(cible)).toEqual(await contenu(source));
  });

  it('changes nothing when a phone restores its own backup', async () => {
    const db = await fermeComplete();
    const avant = await contenu(db);
    await restaurer(db, await creerSauvegarde(db, INFOS));
    expect(await contenu(db)).toEqual(avant);
  });

  it('replaces everything that was there, and leaves the database check log alone', async () => {
    const source = await fermeComplete();
    const cible = await fermeComplete();
    await createCaisse(cible, { nom: 'Après la sauvegarde' });
    const pings = await cible.getAllAsync('SELECT * FROM diagnostic_ping', []);

    await restaurer(cible, await creerSauvegarde(source, INFOS));

    expect(await contenu(cible)).toEqual(await contenu(source));
    expect(await cible.getFirstAsync("SELECT id FROM caisses WHERE nom = 'Après la sauvegarde'", [])).toBeNull();
    expect(await cible.getAllAsync('SELECT * FROM diagnostic_ping', [])).toEqual(pings);
  });

  it('hands out new ids after the backup counter, never a deleted one', async () => {
    const source = await fermeComplete();
    const sauvegarde = await creerSauvegarde(source, INFOS);
    const cible = await nouvelleBase();
    await restaurer(cible, sauvegarde);
    expect(await createCaisse(cible, { nom: 'Nouvelle' })).toBe(sauvegarde.sequences.caisses + 1);
  });

  it('empties a phone when the backup is of a new app', async () => {
    const vide = await nouvelleBase();
    const cible = await fermeComplete();
    await restaurer(cible, await creerSauvegarde(vide, INFOS));
    expect((await contenu(cible)).tables).toEqual((await contenu(vide)).tables);
  });

  it('restores thousands of rows (several rows per statement)', async () => {
    const source = await nouvelleBase();
    const caisse = await createCaisse(source, { nom: 'Grande' });
    for (let i = 0; i < 2_500; i += 1) {
      await createTransaction(source, caisse, { date: '2026-01-01', designation: `ligne ${i}`, depenseMillimes: i + 1 });
    }
    const cible = await nouvelleBase();
    await restaurer(cible, viaJson(await creerSauvegarde(source, INFOS)));
    expect(await contenu(cible)).toEqual(await contenu(source));
  });

  it('counts what a database holds, for the preview', async () => {
    const db = await fermeComplete();
    const compte = await compterDonnees(db);
    expect(Object.keys(compte).sort()).toEqual([...TABLES].sort());
    expect(compte.caisses).toBe(3);
    expect(compte.transactions).toBe(9);
    const verifiee = await verifierSauvegarde(await creerSauvegarde(db, INFOS), ouvrirBaseVide);
    expect(verifiee.compte).toEqual(compte);
    expect(verifiee.infos).toEqual({
      exporteLe: '2026-09-28T15:02:11.000Z',
      versionApplication: '1.0.0',
      plateforme: 'android',
      versionSchema: MIGRATIONS.length,
    });
  });

  it('closes its scratch database, whether the backup passes or not', async () => {
    const sauvegarde = await creerSauvegarde(await fermeComplete(), INFOS);
    const depart = fermees.length;
    await verifierSauvegarde(sauvegarde, ouvrirBaseVide);
    const abimee = { ...sauvegarde, tables: { ...sauvegarde.tables, caisses: [] } };
    await expect(verifierSauvegarde(abimee, ouvrirBaseVide)).rejects.toThrow();
    expect(fermees.slice(depart)).toEqual([1, 1]);
  });

  describe('refuses a backup the database would not hold, and changes nothing', () => {
    let source: TestDb;
    let sauvegarde: Sauvegarde;
    beforeEach(async () => {
      source = await fermeComplete();
      sauvegarde = await creerSauvegarde(source, INFOS);
    });

    const refuse = async (change: (copie: any) => void, message: RegExp) => {
      const copie = JSON.parse(JSON.stringify(sauvegarde));
      change(copie);
      const cible = await fermeComplete();
      const avant = await contenu(cible);
      const essai = restaurer(cible, copie);
      await expect(essai).rejects.toBeInstanceOf(DomainError);
      await expect(essai).rejects.toThrow(message);
      expect(await contenu(cible)).toEqual(avant);
    };

    it('a missing or unknown table', async () => {
      await refuse((s) => delete s.tables.ventes, /manque.*ventes/);
      await refuse((s) => (s.tables.recoltes = []), /inconnue.*recoltes/);
    });

    it('a missing or unknown column', async () => {
      await refuse((s) => delete s.tables.caisses[0].description, /caisses.*description/);
      await refuse((s) => (s.tables.caisses[0].couleur = 'vert'), /caisses.*couleur/);
    });

    it('an amount written as text or with a fraction of a millime', async () => {
      await refuse((s) => (s.tables.transactions[0].depense_millimes = String(s.tables.transactions[0].depense_millimes)), /transactions/);
      await refuse((s) => (s.tables.transactions[0].depense_millimes += 0.5), /transactions/);
    });

    it('a row pointing to nothing', async () => {
      await refuse((s) => (s.tables.transactions[0].caisse_id = 999), /transactions/);
      await refuse((s) => (s.tables.paiements_credit[0].credit_id = 999), /paiements_credit/);
    });

    it('two caisses with one name, a statut that contradicts its amounts', async () => {
      await refuse((s) => (s.tables.caisses[1].nom = s.tables.caisses[0].nom.replace('C', 'c')), /caisses/);
      await refuse((s) => (s.tables.credits[0].statut = 'solde'), /credits/);
    });
  });

  it('brings an older backup up to date with the migrations', async () => {
    // A phone still on schema v2: credits tied to a sale, no motif, no parametres,
    // and a client left with nothing that migration 3 removes on the way in.
    const ancienne = await nouvelleBaseVersion(2);
    await ancienne.execAsync(`
      INSERT INTO sites_vente (id, nom, created_at) VALUES (1, 'Mehrine', '2026-09-27');
      INSERT INTO clients (id, nom, created_at) VALUES (1, 'Karim', '2026-09-27');
      INSERT INTO clients (id, nom, created_at) VALUES (2, 'Oublié', '2026-09-27');
      INSERT INTO ventes (id, site_id, date, montant_millimes, client_id, montant_credit_millimes, created_at)
        VALUES (1, 1, '2026-08-22', 1700000, 1, 1700000, '2026-09-27');
      INSERT INTO credits (id, type, contrepartie_nom, client_id, source_type, source_id,
                           montant_total_millimes, montant_paye_millimes, date_creation, statut, created_at)
        VALUES (1, 'client', 'Karim', 1, 'vente', 1, 1700000, 700000, '2026-08-22', 'partiel', '2026-09-27');
      INSERT INTO paiements_credit (id, credit_id, date, montant_millimes, created_at)
        VALUES (1, 1, '2026-08-27', 700000, '2026-09-27');
    `);
    const sauvegarde = viaJson(await creerSauvegarde(ancienne, INFOS));
    expect(sauvegarde.versionSchema).toBe(2);
    expect(sauvegarde.tables).not.toHaveProperty('parametres');

    const cible = await nouvelleBase();
    const verifiee = await restaurer(cible, sauvegarde);

    expect(verifiee.infos.versionSchema).toBe(2);
    const credit = await cible.getFirstAsync<Record<string, unknown>>('SELECT * FROM credits', []);
    expect(credit).toMatchObject({ id: 1, motif: null, montant_paye_millimes: 700_000, statut: 'partiel' });
    expect(await cible.getAllAsync('SELECT * FROM parametres', [])).toEqual([]);
    expect(await cible.getAllAsync('SELECT nom FROM clients', [])).toEqual([{ nom: 'Karim' }]);
    expect(await cible.getAllAsync('SELECT * FROM paiements_credit', [])).toHaveLength(1);
    expect(await cible.getFirstAsync('PRAGMA user_version', [])).toEqual({ user_version: MIGRATIONS.length });
  });

  it('rolls everything back when writing fails half-way', async () => {
    const source = await fermeComplete();
    const verifiee = await verifierSauvegarde(await creerSauvegarde(source, INFOS), ouvrirBaseVide);
    const cible = await nouvelleBase();
    await createCaisse(cible, { nom: 'À garder' });
    const avant = await contenu(cible);
    const panne: Db = {
      ...cible,
      runAsync: async (sql, params) => {
        if (sql.includes('INSERT INTO "paiements_credit"')) {
          throw new Error('disque plein');
        }
        return cible.runAsync(sql, params);
      },
    };

    await expect(remplacerDonnees(panne, verifiee)).rejects.toThrow('disque plein');
    expect(await contenu(cible)).toEqual(avant);
  });
});

async function nouvelleBaseVersion(version: number) {
  const db = createTestDb();
  bases.push(db);
  await configureDatabase(db);
  await migrate(db, MIGRATIONS.slice(0, version));
  return db;
}
