import { DomainError } from '../../db/errors';
import { errorMessage } from '../errors';

describe('errorMessage', () => {
  it('shows a business rule message as it is', () => {
    expect(errorMessage(new DomainError('Une caisse « Vignes » existe déjà.'))).toBe('Une caisse « Vignes » existe déjà.');
  });

  it('flags anything else as unexpected, with its detail', () => {
    expect(errorMessage(new Error('disk I/O error'))).toBe('Erreur inattendue : disk I/O error');
    expect(errorMessage('boom')).toBe('Erreur inattendue : boom');
  });
});
