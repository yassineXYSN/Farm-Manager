import { StyleSheet, View } from 'react-native';

import { chartColors } from '../../theme';

/**
 * A site's bar: filled with what was collected (Total encaissé), the rest
 * of it what is still owed (Reste à crédit), a 2 dp gap between the two.
 */
export function Jauge({ part }: { part: number }) {
  const rempli = Math.min(Math.max(part, 0), 1);
  return (
    <View style={styles.piste} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {rempli > 0 ? <View style={[styles.segment, { flex: rempli, backgroundColor: chartColors.entree }]} /> : null}
      {rempli > 0 && rempli < 1 ? <View style={styles.ecart} /> : null}
      {rempli < 1 ? <View style={[styles.segment, { flex: 1 - rempli, backgroundColor: chartColors.entreeClair }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  piste: { flexDirection: 'row', height: 12 },
  segment: { borderRadius: 4 },
  ecart: { width: 2 },
});
