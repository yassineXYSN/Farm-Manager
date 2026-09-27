import { StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { colors, fontSize, minTouchSize, radius, spacing } from '../theme';
import { ErrorText } from './ErrorText';

interface Props {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  /** Shown after the input, e.g. "DT". */
  suffix?: string;
  autoFocus?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words';
}

export function TextField({
  label,
  value,
  onChangeText,
  error,
  placeholder,
  multiline,
  keyboardType,
  suffix,
  autoFocus,
  autoCapitalize = 'sentences',
}: Props) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.box, error ? styles.boxError : null]}>
        <TextInput
          accessibilityLabel={label}
          style={[styles.input, multiline && styles.multiline]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          multiline={multiline}
          keyboardType={keyboardType}
          autoFocus={autoFocus}
          autoCapitalize={autoCapitalize}
          textAlignVertical={multiline ? 'top' : 'center'}
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
      {error ? <ErrorText message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { fontSize: fontSize.label, fontWeight: '600', color: colors.text },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: minTouchSize,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
  },
  boxError: { borderColor: colors.danger, borderWidth: 2 },
  input: { flex: 1, fontSize: fontSize.body, color: colors.text, paddingVertical: spacing.sm },
  multiline: { minHeight: 88 },
  suffix: { fontSize: fontSize.body, fontWeight: '600', color: colors.textMuted, marginLeft: spacing.sm },
});
