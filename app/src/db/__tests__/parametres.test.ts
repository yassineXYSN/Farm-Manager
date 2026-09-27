import { createMigratedTestDb, type TestDb } from '../../test-utils/createMigratedTestDb';
import { DEFAULT_RAPPEL_SETTINGS, getRappelSettings, setRappelSettings } from '../parametres';

describe('reminder settings', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await createMigratedTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('reminds 3 days before, at 8:00, until changed', async () => {
    expect(DEFAULT_RAPPEL_SETTINGS).toEqual({ joursAvant: 3, heure: 8, minute: 0 });
    expect(await getRappelSettings(db)).toEqual(DEFAULT_RAPPEL_SETTINGS);
  });

  it('keeps what he chose, stored as readable text', async () => {
    await setRappelSettings(db, { joursAvant: 5, heure: 7, minute: 30 });
    await setRappelSettings(db, { joursAvant: 0, heure: 7, minute: 30 });

    expect(await getRappelSettings(db)).toEqual({ joursAvant: 0, heure: 7, minute: 30 });
    expect(await db.getAllAsync('SELECT cle, valeur FROM parametres ORDER BY cle', [])).toEqual([
      { cle: 'rappel_heure', valeur: '07:30' },
      { cle: 'rappel_jours_avant', valeur: '0' },
    ]);
  });

  it.each([
    { joursAvant: -1, heure: 8, minute: 0 },
    { joursAvant: 31, heure: 8, minute: 0 },
    { joursAvant: 1.5, heure: 8, minute: 0 },
    { joursAvant: 3, heure: 24, minute: 0 },
    { joursAvant: 3, heure: 8, minute: 60 },
  ])('refuses %j, which the screen never offers', async (settings) => {
    await expect(setRappelSettings(db, settings)).rejects.toThrow();
    expect(await getRappelSettings(db)).toEqual(DEFAULT_RAPPEL_SETTINGS);
  });

  it('falls back to the default for a value it cannot read', async () => {
    await db.runAsync(
      "INSERT INTO parametres (cle, valeur) VALUES ('rappel_jours_avant', 'trois'), ('rappel_heure', '8h')",
      [],
    );

    expect(await getRappelSettings(db)).toEqual(DEFAULT_RAPPEL_SETTINGS);
  });
});
