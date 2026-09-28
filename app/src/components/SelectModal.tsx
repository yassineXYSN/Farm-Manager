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

import { colors, fontSize, minTouchSize, radius, spacing } from '../theme';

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
        <View style={[styles.sheet, { maxHeight: height * 0.8, paddingBottom: insets.bottom + spacing.md }]}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <FlatList
            data={options}
            keyExtractor={(option) => option.key}
            keyboardShouldPersistTaps="handled"
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            ListEmptyComponent={emptyText ? <Text style={styles.empty}>{emptyText}</Text> : null}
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
                  {selected && <MaterialCommunityIcons name="check" size={24} color={colors.primary} />}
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
    borderTopLeftRadius: radius * 2,
    borderTopRightRadius: radius * 2,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  title: { fontSize: fontSize.title, fontWeight: '700', color: colors.text, paddingBottom: spacing.xs },
  separator: { height: 1, backgroundColor: colors.border },
  option: {
    minHeight: minTouchSize,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius,
  },
  optionText: { flex: 1, gap: 2 },
  selected: { backgroundColor: colors.selected },
  pressed: { backgroundColor: colors.surfacePressed },
  label: { fontSize: fontSize.body, color: colors.text },
  selectedLabel: { fontWeight: '700', color: colors.primary },
  sublabel: { fontSize: fontSize.label, color: colors.textMuted },
  empty: { fontSize: fontSize.body, color: colors.textMuted, lineHeight: 24, paddingVertical: spacing.sm },
  danger: { color: colors.danger, fontWeight: '600' },
  cancel: {
    minHeight: minTouchSize,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelLabel: { fontSize: fontSize.body, fontWeight: '600', color: colors.text },
});
