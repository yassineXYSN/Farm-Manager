import {
  decrireFichier,
  fichiersASupprimer,
  formatTaille,
  nomCopieAvantImport,
  nomCopieAvantMiseAJour,
  nomCopieAvantRestauration,
  nomExport,
  nomSauvegarde,
} from '../fichiers';

describe('file names', () => {
  it('names a backup after the day, as the brief asks', () => {
    expect(nomSauvegarde('2026-09-28')).toBe('ferme-backup-2026-09-28.json');
  });

  it('names the copy kept before a restore after the minute, on the phone’s clock', () => {
    expect(nomCopieAvantRestauration(new Date(2026, 8, 28, 15, 2))).toBe('ferme-avant-restauration-2026-09-28-15h02.json');
  });

  it('names the copy kept before an update after the layout it had and the minute', () => {
    const nom = nomCopieAvantMiseAJour(5, new Date(2026, 8, 29, 9, 5));
    expect(nom).toBe('ferme-avant-mise-a-jour-v5-2026-09-29-09h05.json');
    expect(decrireFichier(nom)).toEqual({
      type: 'miseAJour',
      libelle: 'Copie avant mise à jour du 29/09/2026 à 09h05',
      tri: '2026-09-29 09h05',
    });
  });

  it('names the copy kept before an Excel import, kept with the copies made before a restore', () => {
    const nom = nomCopieAvantImport(new Date(2026, 8, 29, 18, 40));
    expect(nom).toBe('ferme-avant-import-2026-09-29-18h40.json');
    expect(decrireFichier(nom)).toEqual({
      type: 'copie',
      libelle: 'Copie avant import Excel du 29/09/2026 à 18h40',
      tri: '2026-09-29 18h40',
    });
  });

  it('keeps the 3 latest copies made before an update', () => {
    const noms = [1, 2, 3, 4].map((jour) => nomCopieAvantMiseAJour(5, new Date(2026, 8, jour, 8, 0)));
    expect(fichiersASupprimer(noms)).toEqual([noms[0]]);
  });

  it('names an export after what it holds and its format', () => {
    expect(nomExport(null, '2026-09-28', 'xlsx')).toBe('caisses-2026-09-28.xlsx');
    expect(nomExport(null, '2026-09-28', 'pdf')).toBe('caisses-2026-09-28.pdf');
    expect(nomExport('Vigne', '2026-09-28', 'pdf')).toBe('caisse-Vigne-2026-09-28.pdf');
    expect(nomExport('Projet 2025/2026 : céréales', '2026-09-28', 'xlsx')).toBe('caisse-Projet-2025-2026-céréales-2026-09-28.xlsx');
    expect(nomExport('???', '2026-09-28', 'pdf')).toBe('caisse-2026-09-28.pdf');
  });
});

describe('decrireFichier', () => {
  it('says what a file is, in words', () => {
    expect(decrireFichier('ferme-backup-2026-09-28.json')).toEqual({
      type: 'sauvegarde',
      libelle: 'Sauvegarde du 28/09/2026',
      tri: '2026-09-28 99h99',
    });
    expect(decrireFichier('ferme-avant-restauration-2026-09-28-15h02.json')).toEqual({
      type: 'copie',
      libelle: 'Copie avant restauration du 28/09/2026 à 15h02',
      tri: '2026-09-28 15h02',
    });
  });

  it('ignores any other file', () => {
    expect(decrireFichier('photo.jpg')).toBeNull();
    expect(decrireFichier('ferme-backup-hier.json')).toBeNull();
  });
});

describe('fichiersASupprimer', () => {
  it('keeps the 10 latest backups and the 5 latest copies, never anything else', () => {
    const sauvegardes = Array.from({ length: 12 }, (_, i) => `ferme-backup-2026-09-${String(i + 1).padStart(2, '0')}.json`);
    const copies = Array.from({ length: 7 }, (_, i) => `ferme-avant-restauration-2026-09-28-1${i}h00.json`);
    const noms = [...sauvegardes, ...copies, 'autre.txt'].reverse();
    expect(fichiersASupprimer(noms).sort()).toEqual(
      ['ferme-backup-2026-09-01.json', 'ferme-backup-2026-09-02.json', 'ferme-avant-restauration-2026-09-28-10h00.json', 'ferme-avant-restauration-2026-09-28-11h00.json'].sort(),
    );
  });

  it('deletes nothing while there are few', () => {
    expect(fichiersASupprimer(['ferme-backup-2026-09-28.json'])).toEqual([]);
  });
});

describe('formatTaille', () => {
  it('writes a size the French way', () => {
    expect(formatTaille(850)).toBe('850 octets');
    expect(formatTaille(412_000)).toBe('402 Ko');
    expect(formatTaille(1_250_000)).toBe('1,2 Mo');
  });
});
