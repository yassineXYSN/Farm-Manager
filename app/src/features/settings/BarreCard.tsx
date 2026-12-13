import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Chip } from '../../components/Chip';
import { ErrorText } from '../../components/ErrorText';
import { ONGLETS_CHOIX, type OngletBarre } from '../../db/parametres';
import { LIBELLES_BARRE } from '../../navigation/BottomBar';
import { colors, fonts, fontSize, radii, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { useOngletsBarre, useSaveOngletsBarre } from './barreQueries';

/** Paramètres → which four destinations the bottom bar shows (Accueil stays in the middle). */
export function BarreCard() {
  const choisis = useOngletsBarre();
  const save = useSaveOngletsBarre();
  // Touch the one to replace, then the one that takes its place: the bar always keeps four.
  const [aRemplacer, setARemplacer] = useState<OngletBarre | null>(null);

  const toucher = (onglet: OngletBarre) => {
    if (choisis.includes(onglet)) {
      setARemplacer(aRemplacer === onglet ? null : onglet);
    } else if (aRemplacer) {
      save.mutate([...choisis.filter((o) => o !== aRemplacer), onglet]);
      setARemplacer(null);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Barre du bas</Text>
      <Text style={styles.muted}>
        Touchez une destination de la barre pour la remplacer, puis celle qui prend sa place. Accueil reste toujours au milieu,
        et ce que vous retirez reste accessible depuis l'accueil.
      </Text>
      <View style={styles.chips}>
        {ONGLETS_CHOIX.map((onglet) => (
          <Chip
            key={onglet}
            label={LIBELLES_BARRE[onglet]}
            icon={aRemplacer === onglet ? 'swap-horizontal' : undefined}
            selected={choisis.includes(onglet) && aRemplacer !== onglet}
            onPress={() => toucher(onglet)}
          />
        ))}
      </View>
      {aRemplacer ? <Text style={styles.muted}>Remplacer « {LIBELLES_BARRE[aRemplacer]} » par :</Text> : null}
      {save.error ? <ErrorText message={errorMessage(save.error)} /> : null}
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
  cardTitle: { fontFamily: fonts.condensedBold, fontSize: fontSize.title, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
