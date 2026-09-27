import { DomainError } from '../db/errors';

/** What to show the user when an action fails. */
export function errorMessage(error: unknown): string {
  if (error instanceof DomainError) {
    return error.message;
  }
  const detail = error instanceof Error ? error.message : String(error);
  return `Erreur inattendue : ${detail}`;
}
