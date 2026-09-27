import { formatDateFr, isIsoDate, todayIso } from '../dates';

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
