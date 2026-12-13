import { colors, fonts } from '../theme';

/** Every screen header: on the ground color, flat, title in condensed ink. */
export const headerOptions = {
  headerStyle: { backgroundColor: colors.background },
  headerShadowVisible: false,
  headerTintColor: colors.text,
  headerTitleStyle: { fontFamily: fonts.condensedBold, fontSize: 26, color: colors.text },
  headerTitleAlign: 'left' as const,
};
