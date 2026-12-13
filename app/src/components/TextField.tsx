import { forwardRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type ReturnKeyTypeOptions,
} from 'react-native';

import { colors, fonts, formSize, spacing } from '../theme';
import { ErrorText } from './ErrorText';
import { field } from './fieldStyles';

export interface TextFieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
  placeholder?: string;
  /** A note: two lines tall, grows a little as he types. */
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  /** Shown after the input, e.g. "DT". An amount field is set in big figures. */
  suffix?: string;
  /** Big figures whatever the suffix (a quantity in kg). Default: suffix "DT". */
  amount?: boolean;
  autoFocus?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words';
  /** "next" with onSubmitEditing moves on to the next field without closing the keyboard. */
  returnKeyType?: ReturnKeyTypeOptions;
  onSubmitEditing?: () => void;
  selectTextOnFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
}

export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField(
  {
    label,
    value,
    onChangeText,
    error,
    placeholder,
    multiline,
    keyboardType,
    suffix,
    amount = suffix === 'DT',
    autoFocus,
    autoCapitalize = 'sentences',
    returnKeyType,
    onSubmitEditing,
    selectTextOnFocus,
    onFocus,
    onBlur,
  },
  ref,
) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={field.group}>
      <Text style={field.label}>{label}</Text>
      <View style={[field.box, amount && styles.amountBox, focused && field.focused, error ? field.error : null]}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          style={[styles.input, amount && styles.amountInput, multiline && styles.multiline]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          multiline={multiline}
          numberOfLines={multiline ? 2 : undefined}
          keyboardType={keyboardType}
          autoFocus={autoFocus}
          autoCapitalize={autoCapitalize}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          // Moving on to the next field keeps the keyboard up.
          submitBehavior={!multiline && returnKeyType === 'next' && onSubmitEditing ? 'submit' : undefined}
          selectTextOnFocus={selectTextOnFocus}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={() => {
            setFocused(true);
            onFocus?.();
          }}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          selectionColor={colors.accentPressed}
          cursorColor={colors.text}
        />
        {suffix ? <Text style={[styles.suffix, amount && styles.amountSuffix]}>{suffix}</Text> : null}
      </View>
      {error ? <ErrorText message={error} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  input: { fontFamily: fonts.regular, fontSize: formSize.input, lineHeight: 22, color: colors.text, flex: 1, paddingVertical: spacing.xs + 2 },
  multiline: { minHeight: 52, maxHeight: 110, paddingTop: spacing.sm },
  amountBox: { minHeight: formSize.amount },
  amountInput: {
    fontFamily: fonts.condensedBold,
    fontSize: formSize.amountText,
    lineHeight: 34,
    paddingVertical: 2,
    fontVariant: ['tabular-nums'],
  },
  suffix: { fontFamily: fonts.semibold, fontSize: formSize.input, color: colors.textMuted },
  amountSuffix: { fontFamily: fonts.condensedBold, fontSize: 20, color: colors.textMuted },
});
