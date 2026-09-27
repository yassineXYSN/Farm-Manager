import { normalizeLabel } from '../db/seed/rubriques';

/**
 * Names already used that start like what is being typed (case and accents
 * ignored), to offer as one-tap chips: "kef" offers "Kefi" and "Kéfi Ahmed".
 * The name already typed in full is not offered again.
 */
export function suggestions(noms: string[], typed: string, max = 5): string[] {
  const wanted = normalizeLabel(typed);
  return noms
    .filter((nom) => {
      const normalized = normalizeLabel(nom);
      return normalized.startsWith(wanted) && normalized !== wanted;
    })
    .slice(0, max);
}
