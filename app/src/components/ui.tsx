import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { bandFor, colors, radii, spacing, type } from '../theme';

// The small building blocks every screen shares, so a panel, a total line or
// a section heading looks the same wherever it appears.

/** A white sack-paper panel on the grey ground. */
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

/** A heading inside a screen, with an optional count or action on the right. */
export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={type.section} accessibilityRole="header">
        {title}
      </Text>
      {right}
    </View>
  );
}

/** "Label ........ value" on one line, as on a printed label. */
export function StatLine({
  label,
  value,
  valueStyle,
  strong,
}: {
  label: string;
  value: ReactNode;
  valueStyle?: StyleProp<TextStyle>;
  strong?: boolean;
}) {
  return (
    <View style={styles.statLine}>
      <Text style={[strong ? type.bodyStrong : styles.statLabel, styles.statLabelFlex]}>{label}</Text>
      {typeof value === 'string' ? <Text style={[styles.statValue, valueStyle]}>{value}</Text> : value}
    </View>
  );
}

/**
 * The seed-sack band: a caisse's or a site's own color, with its name
 * printed on it. The signature of the app, carried wherever it appears.
 */
export function Band({
  id,
  children,
  style,
}: {
  id: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const band = bandFor(id);
  return <View style={[styles.band, { backgroundColor: band.fill }, style]}>{children}</View>;
}

/** A band's color as a small square tag, beside a name in a list. */
export function BandSwatch({ id, size = 14 }: { id: number; size?: number }) {
  return (
    <View
      style={{ width: size, height: size, borderRadius: 3, backgroundColor: bandFor(id).fill }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

/** A short status tag: "En retard", "Payé", "Comptant"… with an icon so color is never alone. */
export function Tag({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: 'neutral' | 'success' | 'danger' | 'warning';
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
}) {
  const palette = TAGS[tone];
  return (
    <View style={[styles.tag, { backgroundColor: palette.bg }]}>
      {icon ? <MaterialCommunityIcons name={icon} size={15} color={palette.fg} /> : null}
      <Text style={[styles.tagLabel, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

const TAGS = {
  neutral: { bg: colors.sunken, fg: colors.textMuted },
  success: { bg: colors.successSoft, fg: colors.success },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  warning: { bg: colors.warningSoft, fg: colors.warning },
};

/** The hairline between rows of a list. */
export function ListSeparator() {
  return <View style={styles.separator} />;
}

export const surfaces = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  /** A list's content: room at the bottom so the last row clears the footer. */
  listContent: { paddingBottom: spacing.lg, flexGrow: 1 },
  /** The block above a list: totals, filters. */
  listHeader: { padding: spacing.md, gap: spacing.md },
  /** A row of a list, white on the ground. */
  row: { backgroundColor: colors.surface, paddingHorizontal: spacing.md, paddingVertical: 14, gap: 4 },
  rowPressed: { backgroundColor: colors.surfacePressed },
  /** The header's group of icon buttons. */
  headerButtons: { flexDirection: 'row', alignItems: 'center' },
});

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  statLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.md },
  statLabel: { ...type.body, color: colors.textMuted },
  statLabelFlex: { flexShrink: 1 },
  statValue: { ...type.amount, fontSize: 19, textAlign: 'right', flexShrink: 1 },
  band: { borderRadius: radii.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  tagLabel: { ...type.caption, fontSize: 13 },
  separator: { height: 1, backgroundColor: colors.border },
});
