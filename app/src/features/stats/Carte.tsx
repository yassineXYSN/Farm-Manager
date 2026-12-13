import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing, type } from '../../theme';

interface Props {
  titre: string;
  /** What the card counts, when the title alone could be misread. */
  sousTitre?: string;
  /** Makes the card's title a button (an arrow shows it), e.g. to open its module. */
  onPress?: () => void;
  /** Read by TalkBack for that button: "Ouvrir les crédits". */
  actionLabel?: string;
  children: ReactNode;
}

/** A titled sack-paper panel, one per statistic or module. */
export function Carte({ titre, sousTitre, onPress, actionLabel, children }: Props) {
  const head = (
    <View style={styles.headText}>
      <Text style={type.section} accessibilityRole="header">
        {titre}
      </Text>
      {sousTitre ? <Text style={type.muted}>{sousTitre}</Text> : null}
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
          <View style={styles.arrow}>
            <MaterialCommunityIcons name="arrow-right" size={20} color={colors.text} />
          </View>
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
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    borderRadius: radii.md,
    marginHorizontal: -spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  pressed: { backgroundColor: colors.surfacePressed },
  headText: { flex: 1, gap: 2 },
  arrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.sunken,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
