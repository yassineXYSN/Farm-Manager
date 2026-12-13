import { decalerMois, emptyEmployeForm, emptyVersementForm, moisDe, resteLibelle, toEmployeInput, toVersementInput } from '../employeForm';

describe('employee form', () => {
  it('turns the typed day rate into millimes, with a comma or a point', () => {
    for (const [saisi, millimes] of [['35', 35_000], ['32,5', 32_500], ['32.500', 32_500]] as const) {
      expect(toEmployeInput({ ...emptyEmployeForm(), nom: 'Ali', salaire: saisi })).toMatchObject({ ok: true, input: { nom: 'Ali', salaireJourMillimes: millimes, actif: true } });
    }
  });

  it('asks for a day rate above zero', () => {
    for (const salaire of ['', '0', 'abc', '-5']) {
      expect(toEmployeInput({ ...emptyEmployeForm(), nom: 'Ali', salaire })).toMatchObject({ ok: false });
    }
  });
});

describe('payment form', () => {
  it('starts a salary payment at what he is owed, and an advance empty', () => {
    expect(emptyVersementForm('salaire', '2026-10-31', 87_500, null).montant).toBe('87,5');
    expect(emptyVersementForm('salaire', '2026-10-31', -5_000, null).montant).toBe('');
    expect(emptyVersementForm('avance', '2026-10-31', 87_500, null).montant).toBe('');
    expect(emptyVersementForm('salaire', '2026-10-31', 0, 4).caisseId).toBe(4);
  });

  it('refuses an amount that is not above zero', () => {
    expect(toVersementInput({ type: 'avance', montant: '0', date: '2026-10-01', note: '', caisseId: null })).toMatchObject({ ok: false });
    expect(toVersementInput({ type: 'avance', montant: '50', date: '2026-10-01', note: '', caisseId: 2 })).toEqual({
      ok: true,
      input: { date: '2026-10-01', type: 'avance', montantMillimes: 50_000, note: '', caisseId: 2 },
    });
  });
});

describe('words and months', () => {
  it('says owed, settled or paid ahead', () => {
    expect(resteLibelle(10_000)).toEqual({ libelle: 'Reste à payer', millimes: 10_000, ton: 'du' });
    expect(resteLibelle(0).ton).toBe('quitte');
    expect(resteLibelle(-50_000)).toEqual({ libelle: 'Payé en avance', millimes: 50_000, ton: 'avance' });
  });

  it('moves a month across the year', () => {
    expect(moisDe('2026-10-16')).toBe('2026-10');
    expect(decalerMois('2026-10', -1)).toBe('2026-09');
    expect(decalerMois('2026-01', -1)).toBe('2025-12');
    expect(decalerMois('2026-12', 1)).toBe('2027-01');
  });
});
