import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BarChart } from 'react-native-gifted-charts';

import { chartColors, colors, spacing } from '../../theme';
import type { Graphique } from './graphique';

// The only file importing the chart library (react-native-gifted-charts, drawn
// with react-native-svg): bars per month, scrolled to the latest ones.

const HAUTEUR = 180;

export function MoisChart({ graphique }: { graphique: Graphique }) {
  const [largeur, setLargeur] = useState(0);
  const { graduations } = graphique;
  return (
    <View
      style={styles.chart}
      onLayout={(event) => setLargeur(event.nativeEvent.layout.width)}
      accessible
      accessibilityLabel="Graphique mois par mois. Les montants sont dans le tableau en dessous."
    >
      {graphique.series.length > 1 ? (
        <View style={styles.legende}>
          {graphique.series.map((serie) => (
            <View key={serie.nom} style={styles.cle}>
              <View style={[styles.pastille, { backgroundColor: serie.couleur }]} />
              <Text style={styles.cleTexte}>{serie.nom}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {/* Drawn once the card's width is known: the chart scrolls inside it. */}
      {largeur > 0 ? (
        <BarChart
          data={graphique.barres}
          barWidth={graphique.barWidth}
          width={Math.max(largeur - graphique.largeurAxe - spacing.md, 100)}
          height={HAUTEUR}
          maxValue={graduations.maxMillimes}
          stepValue={graduations.pasMillimes}
          noOfSections={graduations.libelles.length - 1}
          yAxisLabelTexts={graduations.libelles}
          yAxisLabelWidth={graphique.largeurAxe}
          yAxisTextStyle={styles.axe}
          yAxisThickness={0}
          xAxisThickness={1}
          xAxisColor={chartColors.axe}
          xAxisLabelTextStyle={styles.mois}
          xAxisTextNumberOfLines={2}
          rulesType="solid"
          rulesColor={chartColors.grille}
          rulesThickness={1}
          barBorderTopLeftRadius={4}
          barBorderTopRightRadius={4}
          initialSpacing={spacing.sm}
          endSpacing={spacing.xs}
          scrollToEnd
          scrollAnimation={false}
          // The earlier months are off to the left: the bar says there is more.
          showScrollIndicator
          isAnimated={false}
          disablePress
        />
      ) : (
        <View style={{ height: HAUTEUR }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { gap: spacing.sm },
  legende: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  cle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pastille: { width: 14, height: 14, borderRadius: 3 },
  cleTexte: { fontSize: 15, color: colors.text },
  axe: { fontSize: 12, color: colors.textMuted },
  mois: { fontSize: 12, color: colors.textMuted, textAlign: 'center' },
});
