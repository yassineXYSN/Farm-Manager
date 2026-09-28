import { datesDansLigne, retirerDates } from '../dates';

const isos = (line: string) => datesDansLigne(line).map((d) => d.iso);

describe('datesDansLigne', () => {
  it.each([
    ['Date : 12/09/2026', '2026-09-12'],
    ['Le 12-09-2026', '2026-09-12'],
    ['12.09.2026', '2026-09-12'],
    ['Tunis le 5/9/26', '2026-09-05'],
    ['12 / 09 / 2026', '2026-09-12'],
    ['2026-09-12', '2026-09-12'],
    ['DATE 2O/O9/2O26', '2026-09-20'],
    ['le 12 septembre 2026', '2026-09-12'],
    ['LE 1ER SEPT. 2026', '2026-09-01'],
    ['12-sep-2026', '2026-09-12'],
    ['03 aout 2026', '2026-08-03'],
    ['Invoice Date: Jun 26, 2021', '2021-06-26'],
    ['May 16, 2024', '2024-05-16'],
    ['15 fevrier 2026', '2026-02-15'],
    // OCR splitting the year (seen on a photographed facture).
    ['Date : 03/09/2 026', '2026-09-03'],
    ['Date : 03/09/20 26', '2020-09-03'],
    ['12/09/26 1250,000', '2026-09-12'],
  ])('reads %j', (line, iso) => {
    expect(isos(line)).toEqual([iso]);
  });

  it('reads day first, and month first only when day first is impossible', () => {
    expect(isos('03/01/2021')).toEqual(['2021-01-03']);
    expect(isos('12/31/20')).toEqual(['2020-12-31']);
  });

  it('finds several dates on a line, in order', () => {
    expect(isos('Du 01/09/2026 au 15/09/2026')).toEqual(['2026-09-01', '2026-09-15']);
  });

  it('refuses impossible dates and numbers that only look like dates', () => {
    expect(isos('31/02/2026')).toEqual([]);
    expect(isos('Tel 71.234.567')).toEqual([]);
    expect(isos('1.250,000')).toEqual([]);
    expect(isos('MF 1234567/A/M/000')).toEqual([]);
    expect(isos('12 marsouin 2026')).toEqual([]);
  });
});

it('blanks the dates out of a line, keeping everything else in place', () => {
  expect(retirerDates('Le 12.09.2026 TOTAL 110,250')).toBe('Le            TOTAL 110,250');
});
