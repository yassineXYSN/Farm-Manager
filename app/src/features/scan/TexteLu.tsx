import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { colors, fonts, fontSize, minTouchSize, radii, spacing } from '../../theme';

/**
 * "Texte lu sur la facture", folded: everything the phone read, to copy a
 * number from, or to send (the son uses it to improve the reading).
 */
export function TexteLu({ texte }: { texte: string }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => setOuvert(!ouvert)}
        style={styles.header}
        accessibilityRole="button"
        accessibilityState={{ expanded: ouvert }}
      >
        <MaterialCommunityIcons name="text-box-search-outline" size={22} color={colors.text} />
        <Text style={styles.title}>Texte lu sur la facture</Text>
        <MaterialCommunityIcons name={ouvert ? 'chevron-up' : 'chevron-down'} size={24} color={colors.text} />
      </Pressable>
      {ouvert ? (
        <>
          <Text selectable style={styles.texte}>
            {texte}
          </Text>
          <BigButton
            icon="share-variant"
            variant="secondary"
            label="Partager le texte"
            onPress={() => {
              Share.share({ message: texte }).catch(() => undefined);
            }}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.md,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: minTouchSize },
  title: { fontFamily: fonts.semibold, flex: 1, fontSize: fontSize.body, color: colors.text },
  texte: { fontSize: fontSize.label, color: colors.text, fontFamily: 'monospace', lineHeight: 21 },
});
