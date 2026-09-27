import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '../theme';

/**
 * The bar holding a screen's main button at the bottom. Android draws apps
 * edge to edge, so on a screen with no tab bar underneath, the button would
 * sit under the system navigation bar: SafeAreaView pads only as much as
 * this view actually overlaps it (nothing above a tab bar).
 */
export function ScreenFooter({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView edges={['bottom']} style={styles.footer}>
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  footer: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
});
