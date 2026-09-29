import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { requestPinWidget } from 'react-native-android-widget';

import { BigButton } from '../components/BigButton';
import { ErrorText } from '../components/ErrorText';
import { colors, fontSize, radius, spacing } from '../theme';
import { WIDGETS, type NomWidget } from './WidgetAjout';

const MANUEL =
  "Ce téléphone ne permet pas d'ajouter le widget d'ici : appuyez longuement sur l'écran d'accueil, touchez « Widgets », puis « Firemti ».";

/**
 * Paramètres → the three widgets, each put on the home screen with one tap
 * (Android asks to confirm), rather than hunting for them in the launcher.
 */
export function WidgetsCard() {
  const [erreur, setErreur] = useState<string>();
  if (Platform.OS !== 'android') {
    return null;
  }
  const ajouter = async (widgetName: NomWidget) => {
    setErreur(undefined);
    try {
      if (!(await requestPinWidget({ widgetName }))) {
        setErreur(MANUEL);
      }
    } catch {
      setErreur(MANUEL);
    }
  };
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Widgets de l'écran d'accueil</Text>
      <Text style={styles.muted}>
        Un bouton sur l'écran d'accueil pour ajouter une opération, une vente ou un achat sans chercher dans
        l'application. Touchez-en un, puis confirmez.
      </Text>
      {(Object.keys(WIDGETS) as NomWidget[]).map((nom) => (
        <BigButton
          key={nom}
          icon="widgets-outline"
          variant="secondary"
          label={`Ajouter « + ${WIDGETS[nom].libelle} »`}
          onPress={() => ajouter(nom)}
        />
      ))}
      {erreur ? <ErrorText message={erreur} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
    gap: spacing.md,
  },
  title: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  muted: { fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21 },
});
