import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '../../theme';

interface Props {
  titre: string;
  /** What the card counts, when the title alone could be misread. */
  sousTitre?: string;
  children: ReactNode;
}

/** A titled white card, one per statistic. */
export function Carte({ titre, sousTitre, children }: Props) {
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.titre} accessibilityRole="header">
          {titre}
        </Text>
        {sousTitre ? <Text style={styles.sousTitre}>{sousTitre}</Text> : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
    gap: spacing.md,
  },
  head: { gap: 2 },
  titre: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  sousTitre: { fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21 },
});
