// Sized for a non-technical user on a phone: large text, high contrast,
// generous touch targets.
export const colors = {
  primary: '#2F6B3A',
  primaryPressed: '#24532D',
  onPrimary: '#FFFFFF',
  background: '#F6F4EE',
  surface: '#FFFFFF',
  border: '#DDD8CB',
  text: '#1E231F',
  textMuted: '#5C645D',
  success: '#2F6B3A',
  danger: '#B3261E',
  /** Pressed state of white buttons and rows. */
  surfacePressed: '#EFECE3',
  /** Background of a selected chip or option. */
  selected: '#E3EEDF',
  /** Dimmed backdrop behind a bottom sheet or dialog. */
  backdrop: 'rgba(0, 0, 0, 0.4)',
};

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };

export const fontSize = { body: 17, label: 15, title: 22, heading: 28 };

export const radius = 12;

export const minTouchSize = 52;

/**
 * Statistics charts: money in (entrées, ventes, what is owed to us) and money
 * out (dépenses, achats, what we owe). Checked with a colour-blind palette
 * validator on the white card: separation ΔE 9.2 (≥ 8 needed). The app's own
 * green and red above fail that check (ΔE 6.5 for deuteranopia), so bars do
 * not use them; texts keep them. The green is below 3:1 on white: every chart
 * has its numbers written next to it or in a table.
 */
export const chartColors = {
  entree: '#1BAF7A',
  /** The rest of a site's bar: what is still owed on its sales. */
  entreeClair: '#BFE9D8',
  depense: '#EB6834',
  /** Hairlines: one step off the white card, never dashed. */
  grille: '#E8E5DC',
  axe: '#C9C4B6',
};
