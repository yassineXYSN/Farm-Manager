import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';

import { colors } from '../theme';
import { field } from './fieldStyles';

interface Props {
  label: string;
  value: string;
  /** Shown muted, e.g. "Aucune rubrique". */
  empty?: boolean;
  onPress: () => void;
}

/** Looks like a text field, opens a picker. */
export function PickerField({ label, value, empty, onPress }: Props) {
  return (
    <View style={field.group}>
      <Text style={field.label}>{label}</Text>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${value}. Changer`}
        style={({ pressed }) => [field.box, pressed && field.pressed]}
      >
        <Text style={empty ? field.placeholder : field.value} numberOfLines={1}>
          {value}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={24} color={colors.text} />
      </Pressable>
    </View>
  );
}
