// Firemti's look: the books printed like a seed sack. White sack paper on a
// warm grey ground, near-black ink for every word, one sack yellow for the
// main action, and a bold color band per caisse or site. Tuned for reading
// outdoors in bright sun: no grey body text, amounts in heavy condensed
// figures, 48dp+ touch targets.

import type { TextStyle } from 'react-native';

export const colors = {
  /** Screen ground, behind panels and lists. */
  background: '#F1F0EB',
  /** Sack paper: panels, rows, sheets, inputs. */
  surface: '#FFFFFF',
  /** Pressed state of white buttons and rows. */
  surfacePressed: '#EBE9E2',
  /** A recessed area inside a panel (totals strip, inactive track). */
  sunken: '#F6F5F1',
  /** Hairlines between rows and around panels. */
  border: '#DEDBD2',
  /** Input and control outlines: 3:1 against white. */
  outline: '#8E8A7F',
  /** All text and icons. */
  text: '#15140F',
  /** Secondary text: still 7:1 on white, readable in sun. */
  textMuted: '#55524A',
  /** Ink as a fill: selected chips, the active segment, emphasis rules. */
  primary: '#15140F',
  primaryPressed: '#34322B',
  onPrimary: '#FFFFFF',
  /** Sack yellow: the main action on a screen and the active tab. */
  accent: '#FFC629',
  accentPressed: '#EDB100',
  onAccent: '#15140F',
  /** Money in, and what others owe us. */
  success: '#0A7438',
  successSoft: '#E2F2E7',
  /** Money out, what we owe, errors, deletes. */
  danger: '#C02A1B',
  dangerSoft: '#FBE7E4',
  /** Due soon / à crédit, partly paid. */
  warning: '#9A4F00',
  warningSoft: '#FFF0D6',
  /** Background of a selected option in a list. */
  selected: '#FFF3C4',
  /** Dimmed backdrop behind a bottom sheet or dialog. */
  backdrop: 'rgba(21, 20, 15, 0.55)',
};

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };

/** Barlow for words, Barlow Condensed for figures and titles (loaded in App.tsx). */
export const fonts = {
  regular: 'Barlow_400Regular',
  medium: 'Barlow_500Medium',
  semibold: 'Barlow_600SemiBold',
  bold: 'Barlow_700Bold',
  condensed: 'BarlowCondensed_600SemiBold',
  condensedBold: 'BarlowCondensed_700Bold',
  condensedHeavy: 'BarlowCondensed_800ExtraBold',
};

export const fontSize = { caption: 13, label: 15, body: 17, title: 22, heading: 30, display: 44 };

/**
 * The type scale. Few sizes; rank comes from weight and the condensed face.
 * Android ignores fontWeight on a custom font, so each weight is its own family.
 */
export const type = {
  display: { fontFamily: fonts.condensedHeavy, fontSize: fontSize.display, lineHeight: 48, color: colors.text },
  heading: { fontFamily: fonts.condensedBold, fontSize: fontSize.heading, lineHeight: 34, color: colors.text },
  title: { fontFamily: fonts.condensedBold, fontSize: fontSize.title, lineHeight: 26, color: colors.text },
  /** A section heading inside a screen. */
  section: {
    fontFamily: fonts.condensedBold,
    fontSize: 19,
    lineHeight: 24,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.text,
  },
  body: { fontFamily: fonts.regular, fontSize: fontSize.body, lineHeight: 24, color: colors.text },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: fontSize.body, lineHeight: 24, color: colors.text },
  label: { fontFamily: fonts.medium, fontSize: fontSize.label, lineHeight: 20, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: fontSize.label, lineHeight: 20, color: colors.textMuted },
  caption: { fontFamily: fonts.medium, fontSize: fontSize.caption, lineHeight: 18, color: colors.textMuted },
  /** Amounts: heavy condensed figures, tabular so columns line up. */
  amount: { fontFamily: fonts.condensedBold, fontSize: 20, lineHeight: 24, fontVariant: ['tabular-nums'], color: colors.text },
  button: { fontFamily: fonts.semibold, fontSize: fontSize.body, lineHeight: 22 },
} satisfies Record<string, TextStyle>;

export const radius = 10;
export const radii = { sm: 6, md: 10, lg: 16, xl: 24, pill: 999 };

export const minTouchSize = 52;

/**
 * The add forms' compact scale: a whole caisse opération (and its Enregistrer
 * button) fits a 360×800 dp phone without scrolling. Never below 44 dp to touch.
 */
export const formSize = {
  /** A one-line field, a choice button, a form button. */
  field: 46,
  /** The amount field: its figures stay the biggest thing on the form. */
  amount: 54,
  amountText: 28,
  /** Between two fields. */
  gap: 12,
  label: 14,
  input: 16,
  /** One row of the suggestions under a field. */
  suggestion: 44,
};

/** One soft, offset shadow for what floats above the page (sheets, the tab bar). */
export const elevation = {
  shadowColor: '#15140F',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.12,
  shadowRadius: 12,
  elevation: 6,
};

/**
 * The seed-sack bands: each caisse and each site wears one, by id, on every
 * screen that shows it. Saturated enough to tell apart in sun; `on` is the
 * text color printed on the band (≥4.5:1).
 */
export const bands = [
  { fill: '#1F5FBF', on: '#FFFFFF' },
  { fill: '#E08A00', on: '#15140F' },
  { fill: '#0E7C66', on: '#FFFFFF' },
  { fill: '#6B3FA0', on: '#FFFFFF' },
  { fill: '#FFC629', on: '#15140F' },
  { fill: '#8A5A2B', on: '#FFFFFF' },
  { fill: '#C2366E', on: '#FFFFFF' },
  { fill: '#4C7A1C', on: '#FFFFFF' },
] as const;

export type Band = (typeof bands)[number];

export const bandFor = (id: number): Band => bands[(((id - 1) % bands.length) + bands.length) % bands.length];

/** Press feedback, shared by every pressable: a quick, strong ease-out. */
export const motion = { pressScale: 0.97, pressMs: 120, releaseMs: 200 };

/**
 * Statistics charts: money in (entrées, ventes, what is owed to us) and money
 * out (dépenses, achats, what we owe). Checked with a colour-blind palette
 * validator on the white card: separation ΔE 9.2 (≥ 8 needed). The green is
 * below 3:1 on white: every chart has its numbers written next to it or in a
 * table.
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
