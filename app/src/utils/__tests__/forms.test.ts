import { hasUnsavedChanges } from '../forms';

describe('hasUnsavedChanges', () => {
  const initial = { montant: '', date: '2026-09-27', rubriqueId: null as number | null, photoUri: null as string | null };

  it('is false for a form nobody touched', () => {
    expect(hasUnsavedChanges(initial, { ...initial })).toBe(false);
  });

  it('is true as soon as one field differs', () => {
    expect(hasUnsavedChanges(initial, { ...initial, montant: '1' })).toBe(true);
    expect(hasUnsavedChanges(initial, { ...initial, rubriqueId: 3 })).toBe(true);
    expect(hasUnsavedChanges(initial, { ...initial, photoUri: 'file:///x.jpg' })).toBe(true);
  });

  it('is false again once the field is put back', () => {
    expect(hasUnsavedChanges(initial, { ...initial, montant: '' })).toBe(false);
  });
});
