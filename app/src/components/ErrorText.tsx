import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, spacing, type } from '../theme';

/** A French error message under a field or above a form's buttons, with an icon so red is never alone. */
export function ErrorText({ message }: { message: string }) {
  return (
    <View style={styles.row}>
      <MaterialCommunityIcons name="alert-circle" size={18} color={colors.danger} style={styles.icon} />
      <Text style={styles.error} accessibilityRole="alert">
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs + 2 },
  icon: { marginTop: 1 },
  error: { ...type.label, fontFamily: fonts.semibold, color: colors.danger, flex: 1 },
});
