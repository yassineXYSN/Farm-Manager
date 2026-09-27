import { messageFusionnerRubrique, messageSupprimerCaisse, messageSupprimerRubrique } from '../messages';

// Found on the A34: "Les 1 opération de « Test A » passeront…" — the
// confirmations must read correctly for 0, 1 and several opérations.

describe('messageSupprimerCaisse', () => {
  it.each([
    [0, 'Supprimer « Vignes » ? Cette action est définitive.'],
    [1, 'Supprimer « Vignes » et son opération ? Cette action est définitive.'],
    [409, 'Supprimer « Vignes » et ses 409 opérations ? Cette action est définitive.'],
  ])('reads well with %i opération(s)', (n, message) => {
    expect(messageSupprimerCaisse('Vignes', n)).toBe(message);
  });
});

describe('messageFusionnerRubrique', () => {
  it.each([
    [0, '« Électricité » sera supprimée et remplacée par « STEG ».'],
    [1, "L'opération de « Électricité » passera dans « STEG », puis « Électricité » sera supprimée."],
    [12, 'Les 12 opérations de « Électricité » passeront dans « STEG », puis « Électricité » sera supprimée.'],
  ])('reads well with %i opération(s)', (n, message) => {
    expect(messageFusionnerRubrique('Électricité', 'STEG', n)).toBe(message);
  });
});

describe('messageSupprimerRubrique', () => {
  it.each([
    [0, 'Supprimer « Sondage » ?'],
    [1, 'Supprimer « Sondage » ? Son opération restera, sans rubrique.'],
    [3, 'Supprimer « Sondage » ? Ses 3 opérations resteront, sans rubrique.'],
  ])('reads well with %i opération(s)', (n, message) => {
    expect(messageSupprimerRubrique('Sondage', n)).toBe(message);
  });
});
