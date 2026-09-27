import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { colors, fontSize, spacing } from '../theme';

interface Props {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  description: string;
  children?: ReactNode;
}

/** Stand-in for a module that is not built yet. */
export function PlaceholderScreen({ icon, title, description, children }: Props) {
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <MaterialCommunityIcons name={icon} size={64} color={colors.primary} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
  title: { fontSize: fontSize.title, fontWeight: '700', color: colors.text, textAlign: 'center' },
  description: { fontSize: fontSize.body, color: colors.textMuted, textAlign: 'center', lineHeight: 24 },
});
