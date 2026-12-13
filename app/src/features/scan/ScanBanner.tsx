import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, fontSize, radii, spacing } from '../../theme';

interface Props {
  /** The fields the scan could not read ("la date", "le fournisseur"…). */
  nonLus: string[];
  /** Why no text was read, if so. */
  probleme?: string;
}

/** Above a scanned form: check everything, and what could not be read. */
export function ScanBanner({ nonLus, probleme }: Props) {
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <MaterialCommunityIcons name="alert-outline" size={22} color={colors.text} />
        <Text style={styles.text}>
          Vérifiez chaque champ avec la facture : la lecture automatique peut se tromper. Rien n'est enregistré avant
          « Enregistrer ».
        </Text>
      </View>
      {probleme ? <Text style={styles.probleme}>{probleme}</Text> : null}
      {!probleme && nonLus.length > 0 ? <Text style={styles.muted}>Non trouvé : {nonLus.join(', ')}.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: colors.selected, borderRadius: radii.md, padding: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  text: { fontFamily: fonts.regular, flex: 1, fontSize: fontSize.body, color: colors.text, lineHeight: 23 },
  probleme: { fontFamily: fonts.regular, fontSize: fontSize.body, color: colors.danger, lineHeight: 23 },
  muted: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.textMuted },
});
