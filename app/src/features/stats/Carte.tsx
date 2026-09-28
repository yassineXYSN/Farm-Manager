import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '../../theme';

interface Props {
  titre: string;
  /** What the card counts, when the title alone could be misread. */
  sousTitre?: string;
  /** Makes the card's title a button (a chevron shows it), e.g. to open its module. */
  onPress?: () => void;
  /** Read by TalkBack for that button: "Ouvrir les crédits". */
  actionLabel?: string;
  children: ReactNode;
}

/** A titled white card, one per statistic. */
export function Carte({ titre, sousTitre, onPress, actionLabel, children }: Props) {
  const head = (
    <View style={styles.headText}>
      <Text style={styles.titre} accessibilityRole="header">
        {titre}
      </Text>
      {sousTitre ? <Text style={styles.sousTitre}>{sousTitre}</Text> : null}
    </View>
  );
  return (
    <View style={styles.card}>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={actionLabel ?? titre}
          style={({ pressed }) => [styles.head, pressed && styles.pressed]}
        >
          {head}
          <MaterialCommunityIcons name="chevron-right" size={28} color={colors.textMuted} />
        </Pressable>
      ) : (
        head
      )}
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
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, borderRadius: radius },
  pressed: { backgroundColor: colors.surfacePressed },
  headText: { flex: 1, gap: 2 },
  titre: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  sousTitre: { fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21 },
});
