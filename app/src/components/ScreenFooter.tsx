import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useContext, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing } from '../theme';

/**
 * The bar holding a screen's main button at the bottom. Android draws apps
 * edge to edge: on a screen pushed above the tabs, the button would sit under
 * the system navigation bar, so it is lifted by that bar's height. Inside a
 * tab, the tab bar already sits between them and nothing is added.
 */
export function ScreenFooter({ children }: { children: ReactNode }) {
  const insideTabs = useContext(BottomTabBarHeightContext) !== undefined;
  const { bottom } = useSafeAreaInsets();
  return <View style={[styles.footer, { paddingBottom: spacing.md + (insideTabs ? 0 : bottom) }]}>{children}</View>;
}

const styles = StyleSheet.create({
  footer: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
});
