import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, minTouchSize, radii, spacing, type } from '../theme';

export interface SelectOption {
  key: string;
  label: string;
  sublabel?: string;
  /** Shown in red, for destructive actions. */
  danger?: boolean;
}

interface Props {
  visible: boolean;
  title: string;
  options: SelectOption[];
  selectedKey?: string;
  onSelect: (key: string) => void;
  onClose: () => void;
  /** Extra content under the list, e.g. an inline "new rubrique" field. */
  footer?: ReactNode;
  /** Shown instead of an empty list. */
  emptyText?: string;
}

/** A bottom sheet listing choices (a picker) or actions (a menu). */
export function SelectModal({ visible, title, options, selectedKey, onSelect, onClose, footer, emptyText }: Props) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable style={styles.dismissArea} onPress={onClose} accessibilityLabel="Fermer" />
        <View style={[styles.sheet, { maxHeight: height * 0.82, paddingBottom: insets.bottom + spacing.md }]}>
          <View style={styles.handle} />
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <FlatList
            data={options}
            keyExtractor={(option) => option.key}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={emptyText ? <Text style={styles.empty}>{emptyText}</Text> : null}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => {
              const selected = item.key === selectedKey;
              return (
                <Pressable
                  onPress={() => onSelect(item.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [styles.option, selected && styles.selected, pressed && styles.pressed]}
                >
                  <View style={styles.optionText}>
                    <Text style={[styles.label, item.danger && styles.danger, selected && styles.selectedLabel]}>
                      {item.label}
                    </Text>
                    {item.sublabel ? <Text style={styles.sublabel}>{item.sublabel}</Text> : null}
                  </View>
                  {selected ? (
                    <View style={styles.check}>
                      <MaterialCommunityIcons name="check" size={18} color={colors.onPrimary} />
                    </View>
                  ) : null}
                </Pressable>
              );
            }}
          />
          {footer}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
          >
            <Text style={styles.cancelLabel}>Annuler</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: 'flex-end' },
  dismissArea: { flex: 1 },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: spacing.xs },
  title: { ...type.title, paddingBottom: spacing.xs },
  list: { gap: 2 },
  option: {
    minHeight: minTouchSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md - 4,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
  },
  optionText: { flex: 1, gap: 2 },
  selected: { backgroundColor: colors.selected },
  pressed: { backgroundColor: colors.surfacePressed },
  label: { ...type.body },
  selectedLabel: { fontFamily: fonts.bold },
  sublabel: { ...type.muted },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  empty: { ...type.body, color: colors.textMuted, paddingVertical: spacing.sm },
  danger: { color: colors.danger, fontFamily: fonts.semibold },
  cancel: {
    minHeight: minTouchSize,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: colors.text,
    marginTop: spacing.xs,
  },
  cancelLabel: { ...type.button, color: colors.text },
});
