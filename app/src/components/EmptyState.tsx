import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, spacing } from '../theme';

interface Props {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  message?: string;
}

/** What an empty list shows instead of nothing: what is missing and how to add it. */
export function EmptyState({ icon, title, message }: Props) {
  return (
    <View style={styles.container}>
      <MaterialCommunityIcons name={icon} size={56} color={colors.textMuted} />
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.lg, gap: spacing.sm },
  title: { fontSize: fontSize.title, fontWeight: '700', color: colors.text, textAlign: 'center' },
  message: { fontSize: fontSize.body, color: colors.textMuted, textAlign: 'center', lineHeight: 24 },
});
