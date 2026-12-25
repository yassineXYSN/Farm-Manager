import type { RappelSettings } from '../../../db/parametres';
import { formatDinars } from '../../../utils/currency';
import { makeCredit } from '../../../test-utils/makeCredit';
import { joursAvantLabel, planifierRappels, titreRappel } from '../rappels';

const settings: RappelSettings = { joursAvant: 3, heure: 8, minute: 0 };
// 27 September 2026, 10:00 on the phone's clock.
const now = new Date(2026, 8, 27, 10, 0);
const when = (dateEcheance: string | null, changes: Partial<RappelSettings> = {}, at = now) =>
  planifierRappels([makeCredit({ dateEcheance })], { ...settings, ...changes }, at).map((r) => r.date);

describe('planifierRappels', () => {
  it('reminds N days before the due date, at the chosen hour', () => {
    expect(planifierRappels([makeCredit({ id: 7, dateEcheance: '2026-10-05' })], settings, now)).toEqual([
      {
        creditId: 7,
        date: new Date(2026, 9, 2, 8, 0),
        titre: `Karim nous doit ${formatDinars(1_700_000)}`,
        texte: 'À payer avant le 05/10/2026 — dans 3 jours.',
      },
    ]);
  });

  it('reminds on the due date itself when N days before has already passed', () => {
    expect(when('2026-09-29')).toEqual([new Date(2026, 8, 29, 8, 0)]);
    expect(planifierRappels([makeCredit({ dateEcheance: '2026-09-29' })], settings, now)[0].texte).toBe(
      "À payer aujourd'hui (29/09/2026).",
    );
  });

  it('reminds today only if the hour has not passed yet', () => {
    expect(when('2026-09-27')).toEqual([]);
    expect(when('2026-09-27', {}, new Date(2026, 8, 27, 7, 0))).toEqual([new Date(2026, 8, 27, 8, 0)]);
  });

  it('says "demain" the day before', () => {
    expect(planifierRappels([makeCredit({ dateEcheance: '2026-10-05' })], { ...settings, joursAvant: 1 }, now)[0].texte).toBe(
      'À payer avant le 05/10/2026 — demain.',
    );
  });

  it('does not remind of what is overdue, paid, or has no due date', () => {
    expect(when('2026-09-20')).toEqual([]);
    expect(when(null)).toEqual([]);
    expect(planifierRappels([makeCredit({ statut: 'solde', resteMillimes: 0 })], settings, now)).toEqual([]);
  });

  it('follows the chosen number of days and hour', () => {
    expect(when('2026-10-05', { joursAvant: 0, heure: 21, minute: 15 })).toEqual([new Date(2026, 9, 5, 21, 15)]);
    expect(when('2026-10-30', { joursAvant: 30, heure: 7, minute: 30 })).toEqual([new Date(2026, 8, 30, 7, 30)]);
  });
});

describe('titreRappel', () => {
  it('says who owes whom what is still owed', () => {
    expect(titreRappel(makeCredit({ resteMillimes: 1_000_000 }))).toBe(`Karim nous doit ${formatDinars(1_000_000)}`);
    expect(titreRappel(makeCredit({ type: 'fournisseur', contrepartieNom: 'Station Agil', resteMillimes: 700_000 }))).toBe(
      `Nous devons ${formatDinars(700_000)} à Station Agil`,
    );
  });
});

describe('joursAvantLabel', () => {
  it('says how long before the due date, in his words', () => {
    expect([0, 1, 3].map(joursAvantLabel)).toEqual(['Le jour même', '1 jour avant', '3 jours avant']);
  });
});
