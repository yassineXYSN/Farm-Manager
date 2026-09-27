import { isIsoDate } from '../utils/dates';
import { DomainError } from './errors';

// Programming errors (plain Error): the UI must convert amounts with
// utils/currency.ts and dates with utils/dates.ts before calling a repository.

export function assertMillimes(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a whole, non-negative number of millimes, got ${value}`);
  }
}

export function assertIsoDate(value: string, label = 'date'): void {
  if (!isIsoDate(value)) {
    throw new Error(`${label} must be 'YYYY-MM-DD', got ${JSON.stringify(value)}`);
  }
}

// User errors (DomainError).

export function requiredText(value: string, message: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new DomainError(message);
  }
  return trimmed;
}

export function optionalText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

export const nowIso = () => new Date().toISOString();
