import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, elevation, radii, spacing, type } from '../theme';
import { BigButton } from './BigButton';
import { ErrorText } from './ErrorText';
import { TextField } from './TextField';

interface Props {
  visible: boolean;
  title: string;
  label: string;
  initialValue?: string;
  confirmLabel: string;
  onConfirm: (value: string) => void;
  onClose: () => void;
  error?: string;
  busy?: boolean;
  /** Extra fields under the text field, e.g. the sens of a new rubrique. */
  children?: ReactNode;
}

/** Asks for one piece of text (a name) in a dialog; works on Android, unlike Alert.prompt. */
export function TextPromptModal({
  visible,
  title,
  label,
  initialValue = '',
  confirmLabel,
  onConfirm,
  onClose,
  error,
  busy,
  children,
}: Props) {
  const [value, setValue] = useState(initialValue);
  useEffect(() => {
    if (visible) {
      setValue(initialValue);
    }
  }, [visible, initialValue]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fermer" />
        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <TextField label={label} value={value} onChangeText={setValue} autoFocus />
          {children}
          {error ? <ErrorText message={error} /> : null}
          <View style={styles.actions}>
            <BigButton label={confirmLabel} onPress={() => onConfirm(value)} disabled={busy} />
            <BigButton label="Annuler" variant="secondary" onPress={onClose} disabled={busy} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'center', padding: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.lg, gap: spacing.md, ...elevation },
  title: { ...type.title },
  actions: { gap: spacing.sm, marginTop: spacing.xs },
});
