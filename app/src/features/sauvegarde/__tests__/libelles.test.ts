import { dateExport, resumeDonnees } from '../libelles';

describe('resumeDonnees', () => {
  it('names what he typed, singular or plural', () => {
    expect(resumeDonnees({ caisses: 3, transactions: 412, rubriques: 30, ventes: 1, approvisionnements: 0, credits: 5 })).toBe(
      '3 caisses, 412 opérations, 1 vente, 5 crédits',
    );
  });

  it('says nothing for a new phone, whose only rows are the default rubriques', () => {
    expect(resumeDonnees({ caisses: 0, rubriques: 30 })).toBeNull();
  });
});

describe('dateExport', () => {
  it("reads the export's time on the phone's clock", () => {
    const local = new Date(2026, 8, 28, 15, 2);
    expect(dateExport(local.toISOString())).toBe('28/09/2026 à 15:02');
  });

  it('gives null for a missing or broken date', () => {
    expect(dateExport('')).toBeNull();
    expect(dateExport('hier')).toBeNull();
  });
});
