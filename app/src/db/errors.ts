/**
 * A business rule the user ran into. The message is French and meant to be
 * shown as-is in the UI. Any other Error from a repository is a bug.
 */
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainError';
  }
}
