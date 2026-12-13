import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { requestPinWidget } from 'react-native-android-widget';

import { BigButton } from '../components/BigButton';
import { ErrorText } from '../components/ErrorText';
import { colors, fonts, fontSize, radii, spacing } from '../theme';
import { WIDGETS, type NomWidget } from './WidgetAjout';

const MANUEL =
  "Ce téléphone ne permet pas d'ajouter le widget d'ici : appuyez longuement sur l'écran d'accueil, touchez « Widgets », puis « Firemti ».";

/**
 * Paramètres → the widgets, each put on the home screen with one tap
 * (Android asks to confirm), rather than hunting for them in the launcher.
 */
export function WidgetsCard() {
  const [erreur, setErreur] = useState<string>();
  if (Platform.OS !== 'android') {
    return null;
  }
  const ajouter = async (widgetName: NomWidget | 'StatsFerme') => {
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
        Un bouton sur l'écran d'accueil pour ajouter une opération, une vente, un achat ou un mouvement de stock, ou
        pointer vos employés, sans chercher dans l'application. Le widget « Chiffres » affiche d'un coup d'œil le total
        des caisses, ce qu'on vous doit, ce que vous devez et les dépenses du mois. Touchez-en un, puis confirmez.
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
      <BigButton icon="chart-box-outline" variant="secondary" label="Ajouter « Chiffres »" onPress={() => ajouter('StatsFerme')} />
      {erreur ? <ErrorText message={erreur} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  title: { fontFamily: fonts.condensedBold, fontSize: fontSize.title, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21 },
});
