import {
  daysBetween,
  formatDateFr,
  formatHeure,
  formatMois,
  formatMoisCourt,
  isIsoDate,
  isoToLocalDate,
  localDateTime,
  serieExcel,
  todayIso,
  yesterdayIso,
} from '../dates';

describe('formatHeure', () => {
  it('writes a time of day as the phone shows it, on 24 hours', () => {
    expect(formatHeure(8, 0)).toBe('08:00');
    expect(formatHeure(21, 5)).toBe('21:05');
  });
});

describe('daysBetween', () => {
  it('counts whole days forward and back, across months and a clock change', () => {
    expect(daysBetween('2026-09-27', '2026-09-27')).toBe(0);
    expect(daysBetween('2026-09-27', '2026-09-28')).toBe(1);
    expect(daysBetween('2026-09-27', '2026-10-05')).toBe(8);
    expect(daysBetween('2026-09-27', '2026-09-22')).toBe(-5);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
  });
});

describe('localDateTime', () => {
  it('is that day at that time on the phone clock, some days earlier if asked', () => {
    expect(localDateTime('2026-10-05', 8, 0)).toEqual(new Date(2026, 9, 5, 8, 0));
    expect(localDateTime('2026-10-02', 21, 15, -3)).toEqual(new Date(2026, 8, 29, 21, 15));
  });
});

describe('isIsoDate', () => {
  it('accepts a real calendar day', () => {
    expect(isIsoDate('2026-09-27')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
  });

  it.each(['2026-02-30', '2026-13-01', '27/09/2026', '2026-9-7', '', '2026-09-27T10:00'])(
    'rejects %j',
    (value) => {
      expect(isIsoDate(value)).toBe(false);
    },
  );
});

describe('todayIso', () => {
  it('uses the local day, not UTC — just after midnight in Tunisia is still today', () => {
    expect(todayIso(new Date(2026, 8, 27, 0, 30))).toBe('2026-09-27');
  });
});

describe('formatDateFr', () => {
  it('shows the day first, as in his sheets', () => {
    expect(formatDateFr('2026-09-07')).toBe('07/09/2026');
  });
});

describe('yesterdayIso', () => {
  it('steps back across a month end', () => {
    expect(yesterdayIso(new Date(2026, 2, 1, 9, 0))).toBe('2026-02-28');
  });
});

describe('isoToLocalDate', () => {
  it('gives midnight of that day on the phone clock, for the date picker', () => {
    const date = isoToLocalDate('2026-09-27');

    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([2026, 8, 27, 0]);
    expect(todayIso(date)).toBe('2026-09-27');
  });
});

describe('formatMois', () => {
  it('names the month in full, as a heading', () => {
    expect(formatMois('2026-09')).toBe('Septembre 2026');
    expect(formatMois('2027-02')).toBe('Février 2027');
    expect(formatMois('2025-08')).toBe('Août 2025');
  });
});

describe('formatMoisCourt', () => {
  it('abbreviates the month the French way, for a chart', () => {
    expect(formatMoisCourt('2026-09')).toBe('sept.');
    expect(formatMoisCourt('2026-01')).toBe('janv.');
    expect(formatMoisCourt('2026-05')).toBe('mai');
    expect(formatMoisCourt('2026-06')).toBe('juin');
    expect(formatMoisCourt('2026-07')).toBe('juil.');
    expect(formatMoisCourt('2025-12')).toBe('déc.');
  });
});

describe('serieExcel', () => {
  it("counts days the way Excel stores a date (1 = 01/01/1900, with Excel's phantom 29/02/1900)", () => {
    expect(serieExcel('1900-03-01')).toBe(61);
    expect(serieExcel('2025-01-01')).toBe(45658);
    expect(serieExcel('2025-10-06')).toBe(45936);
    expect(serieExcel('2026-09-28')).toBe(46293);
  });
});
