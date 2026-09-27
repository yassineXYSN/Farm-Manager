export type Sens = 'entree' | 'depense' | 'les_deux';

export interface DefaultRubrique {
  nom: string;
  sens: Sens;
  /** Spellings found in the reference workbooks that mean this rubrique. */
  variantes: string[];
}

/**
 * Rubriques created on first launch (migration 2). The farmer can rename or
 * delete any of them; they are data, not an enum. Source: the rubriques typed
 * in `reference/caisse 2025 - 2026.xlsx` with spelling variants merged, plus
 * the "Répartition des dépenses" footer categories he never typed.
 * ⏳ Pending the farmer's review — ARCHITECTURE.md → Open questions, point 3.
 */
export const DEFAULT_RUBRIQUES: DefaultRubrique[] = [
  { nom: 'Manœuvre', sens: 'depense', variantes: ['manœuvres', "main-d'œuvre", "Main d'oeuvre"] },
  { nom: 'Réparation et entretien', sens: 'depense', variantes: ['reparation et entretien', 'Réparation', 'Entretien'] },
  { nom: 'Divers', sens: 'depense', variantes: ['divert', 'Achats Divers'] },
  { nom: 'Mazout', sens: 'depense', variantes: ['Gasoil', 'Gazoil'] },
  { nom: 'Construction', sens: 'depense', variantes: ['construction depot'] },
  { nom: 'Zakat', sens: 'depense', variantes: ['zaket'] },
  { nom: 'Irrigation', sens: 'depense', variantes: ["Eau d'irrigation"] },
  { nom: 'Location', sens: 'depense', variantes: ['location engin', 'Location Engins'] },
  { nom: 'Équipement', sens: 'depense', variantes: [] },
  { nom: 'Matériel', sens: 'depense', variantes: ['Matériels'] },
  { nom: 'Fumier', sens: 'depense', variantes: [] },
  { nom: 'Engrais', sens: 'depense', variantes: ['fertilisation', 'ammonitre'] },
  { nom: 'Transport', sens: 'depense', variantes: [] },
  { nom: 'STEG', sens: 'depense', variantes: [] },
  { nom: 'Électricité', sens: 'depense', variantes: [] },
  { nom: 'Eau', sens: 'depense', variantes: ['eau pour ttt'] },
  { nom: 'Investissement', sens: 'depense', variantes: [] },
  { nom: 'Palissage', sens: 'depense', variantes: [] },
  { nom: 'Aménagement studio', sens: 'depense', variantes: [] },
  { nom: 'Semences', sens: 'depense', variantes: [] },
  { nom: 'Pesticides', sens: 'depense', variantes: [] },
  { nom: 'Pièces de rechange', sens: 'depense', variantes: ['pièces de rechanges'] },
  { nom: 'Frais moisson', sens: 'depense', variantes: [] },
  { nom: 'Loyer', sens: 'depense', variantes: ['location parcelle'] },
  { nom: 'Plantes', sens: 'depense', variantes: [] },
  { nom: 'Plantation', sens: 'depense', variantes: [] },
  { nom: 'Sondage', sens: 'depense', variantes: [] },
  { nom: 'Station', sens: 'depense', variantes: ['satation'] },
  { nom: 'Dépenses extra', sens: 'depense', variantes: ['Extra'] },
  { nom: 'Alimentation caisse', sens: 'entree', variantes: ['alimentation caisse am Md', 'alientation caisse'] },
];

/** "main-d'œuvre " → "main d oeuvre": ignores case, accents, punctuation and stray spaces. */
export function normalizeLabel(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/œ/gi, 'oe')
    .toLowerCase()
    .replace(/[-'’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The default rubrique a spelling from the old sheets belongs to (the seed test checks every spelling has one). */
export function findDefaultRubrique(label: string): DefaultRubrique | undefined {
  const wanted = normalizeLabel(label);
  return DEFAULT_RUBRIQUES.find((rubrique) =>
    [rubrique.nom, ...rubrique.variantes].some((spelling) => normalizeLabel(spelling) === wanted),
  );
}
