import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import type { RootStackParamList, VueStats } from '../../navigation/types';
import { colors, spacing } from '../../theme';
import { ApproStats } from './ApproStats';
import { CaissesStats } from './CaissesStats';
import { VentesStats } from './VentesStats';

type Props = NativeStackScreenProps<RootStackParamList, 'Statistiques'>;

const VUES: { value: VueStats; label: string }[] = [
  { value: 'caisses', label: 'Caisses' },
  { value: 'ventes', label: 'Ventes' },
  // As under the tab: the full word does not fit a third of a phone.
  { value: 'appro', label: 'Appro.' },
];

/** Where the money went and came from, one module at a time. */
export function StatistiquesScreen({ route }: Props) {
  const { vue: vueDemandee, caisseId, siteId } = route.params ?? {};
  const [vue, setVue] = useState<VueStats>(vueDemandee ?? 'caisses');

  // Opened again from a caisse or a site while already open underneath.
  useEffect(() => {
    if (vueDemandee) {
      setVue(vueDemandee);
    }
  }, [vueDemandee, caisseId, siteId]);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <SegmentedSwitch options={VUES} value={vue} onChange={setVue} />
      </View>
      {/* Keyed on what was asked for, so a new request starts on that caisse / site. */}
      {vue === 'caisses' ? (
        <CaissesStats key={`caisse-${caisseId}`} caisseIdInitial={caisseId} />
      ) : vue === 'ventes' ? (
        <VentesStats key={`site-${siteId}`} siteIdInitial={siteId} />
      ) : (
        <ApproStats />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
});
