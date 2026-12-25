import { normalizeLabel } from '../db/seed/rubriques';

/**
 * Names already used that start like what is being typed (case and accents
 * ignored), to offer as one-tap chips: "kef" offers "Karim" and "Kéfi Ahmed".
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

export interface Suggestion {
  nom: string;
  /** The part of `nom` that matches what was typed, printed in bold: [debut, fin[. */
  debut: number;
  fin: number;
}

/**
 * normalizeLabel, done character by character so that each character of the
 * result points back to where it comes from in the name (to bold the match).
 */
export function normaliserAvecPositions(nom: string): { texte: string; origine: number[] } {
  let texte = '';
  const origine: number[] = [];
  for (let i = 0; i < nom.length; i++) {
    const morceau = nom[i]
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/œ/gi, 'oe')
      .toLowerCase()
      .replace(/[-'’]/g, ' ')
      .replace(/\s/g, ' ');
    for (const c of morceau) {
      if (c === ' ' && (texte === '' || texte.endsWith(' '))) {
        continue;
      }
      texte += c;
      origine.push(i);
    }
  }
  while (texte.endsWith(' ')) {
    texte = texte.slice(0, -1);
    origine.pop();
  }
  return { texte, origine };
}

/**
 * What to offer under a field, best first (case and accents ignored): the
 * names that start like what is typed, then those with a word that does,
 * then those that contain it; within each, the order given (most recent or
 * most used first). Nothing typed: the first names given. The name typed in
 * full, and a name given twice, are offered once at most.
 */
export function rechercher(noms: string[], tape: string, max = 5): Suggestion[] {
  const cle = normalizeLabel(tape);
  const vus = new Set<string>();
  const groupes: Suggestion[][] = [[], [], []];
  for (const nom of noms) {
    const { texte, origine } = normaliserAvecPositions(nom);
    if (!texte || texte === cle || vus.has(texte)) {
      continue;
    }
    vus.add(texte);
    if (!cle) {
      groupes[0].push({ nom, debut: 0, fin: 0 });
      continue;
    }
    const mot = texte.indexOf(` ${cle}`);
    const i = texte.startsWith(cle) ? 0 : mot >= 0 ? mot + 1 : texte.indexOf(cle);
    if (i < 0) {
      continue;
    }
    groupes[i === 0 ? 0 : mot >= 0 ? 1 : 2].push({ nom, debut: origine[i], fin: origine[i + cle.length - 1] + 1 });
  }
  return groupes.flat().slice(0, max);
}

/** True when `nom` is one of `noms`, case and accents ignored. */
export const estConnu = (noms: string[], nom: string) => {
  const cle = normalizeLabel(nom);
  return cle !== '' && noms.some((n) => normalizeLabel(n) === cle);
};
