import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing, type } from '../theme';
import { BigButton } from './BigButton';

interface Props {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  message?: string;
  /** A button to add what is missing, where the screen has none of its own. */
  action?: { label: string; icon?: keyof typeof MaterialCommunityIcons.glyphMap; onPress: () => void };
}

/** What an empty list shows instead of nothing: what is missing and how to add it. */
export function EmptyState({ icon, title, message, action }: Props) {
  return (
    <View style={styles.container}>
      <View style={styles.tag}>
        <MaterialCommunityIcons name={icon} size={36} color={colors.text} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {action ? (
        <View style={styles.action}>
          <BigButton variant="secondary" icon={action.icon ?? 'plus'} label={action.label} onPress={action.onPress} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.lg, gap: spacing.sm },
  tag: {
    width: 72,
    height: 72,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    marginBottom: spacing.sm,
    transform: [{ rotate: '-4deg' }],
  },
  title: { ...type.title, textAlign: 'center' },
  message: { ...type.body, color: colors.textMuted, textAlign: 'center', maxWidth: 340 },
  action: { alignSelf: 'stretch', marginTop: spacing.md },
});
