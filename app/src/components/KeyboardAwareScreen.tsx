import { useHeaderHeight } from '@react-navigation/elements';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';

import { colors } from '../theme';

/**
 * A form screen that shrinks above the keyboard so the focused field stays
 * visible. KeyboardAvoidingView measures itself from below the screen header,
 * so without the header's height as offset it under-shrinks by exactly that
 * much (found on the Galaxy A34: the Note field ended up behind the keyboard).
 */
export function KeyboardAwareScreen({ children }: { children: ReactNode }) {
  const headerHeight = useHeaderHeight();
  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={headerHeight}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
});
