import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, fontSize, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatMois } from '../../utils/dates';
import { ChartBoundary } from './ChartBoundary';
import { graphiqueMois, type SerieMois } from './graphique';
import { MoisChart } from './MoisChart';

interface Props {
  /** 'YYYY-MM', oldest first, every month present. */
  mois: string[];
  series: SerieMois[];
  /** Said instead of a chart when there is nothing to draw. */
  vide: string;
}

/** A month chart and, under it, the same numbers in a table, newest month first. */
export function ParMois({ mois, series, vide }: Props) {
  const graphique = graphiqueMois(mois, series);
  if (!graphique) {
    return <Text style={styles.vide}>{vide}</Text>;
  }
  const lignes = mois.map((m, index) => ({ m, index })).reverse();
  return (
    <View style={styles.bloc}>
      <ChartBoundary>
        <MoisChart graphique={graphique} />
      </ChartBoundary>
      <View>
        <Text style={styles.unite}>Montants en dinars (DT)</Text>
        <View style={[styles.ligne, styles.entete]}>
          <Text style={[styles.mois, styles.titre]}>Mois</Text>
          {graphique.series.map((serie) => (
            <Text key={serie.nom} style={[styles.valeur, styles.titre]}>
              {serie.nom}
            </Text>
          ))}
        </View>
        {lignes.map(({ m, index }) => (
          <View key={m} style={styles.ligne}>
            <Text style={styles.mois}>{formatMois(m)}</Text>
            {graphique.series.map((serie) => {
              const valeur = serie.valeursMillimes[index];
              return (
                <Text key={serie.nom} style={styles.valeur}>
                  {valeur === 0 ? '—' : formatDinars(valeur, { unit: false })}
                </Text>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: spacing.md },
  vide: { fontFamily: fonts.regular, fontSize: fontSize.body, color: colors.textMuted, lineHeight: 24 },
  ligne: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  unite: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, paddingBottom: spacing.xs },
  entete: { paddingTop: 0 },
  titre: { fontFamily: fonts.bold, color: colors.textMuted },
  // Wider than an amount: "Septembre 2026" stays on one line.
  mois: { fontFamily: fonts.regular, flex: 1.4, fontSize: fontSize.label, color: colors.text },
  valeur: { fontFamily: fonts.regular, flex: 1, fontSize: fontSize.label, color: colors.text, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
