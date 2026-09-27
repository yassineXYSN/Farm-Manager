import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from 'react-native';

import { colors, minTouchSize, spacing } from '../theme';

interface Props {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  /** Read by TalkBack; the icon alone says nothing. */
  label: string;
  onPress: () => void;
}

/** An icon button for a screen header (edit, settings…). */
export function HeaderIconButton({ icon, label, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={spacing.sm}
      style={{ minWidth: minTouchSize, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <MaterialCommunityIcons name={icon} size={26} color={colors.text} />
    </Pressable>
  );
}
