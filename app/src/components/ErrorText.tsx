import { StyleSheet, Text } from 'react-native';

import { colors, fontSize } from '../theme';

/** A French error message under a field or above a form's buttons. */
export function ErrorText({ message }: { message: string }) {
  return (
    <Text style={styles.error} accessibilityRole="alert">
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: fontSize.label, fontWeight: '600', color: colors.danger, lineHeight: 21 },
});
