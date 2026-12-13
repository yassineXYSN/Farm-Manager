import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { DateField } from '../../components/DateField';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import { ListSeparator, StatLine, surfaces } from '../../components/ui';
import { gagne, type PointageJour, type Presence } from '../../db/employes';
import type { RootStackParamList } from '../../navigation/types';
import { colors, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatDateFr, todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { useFermeture } from '../rapide/useFermeture';
import { usePointagesJour, usePointerTous, useSetPointage } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'Pointage'>;

type Choix = '0' | '1' | '2';

const CHOIX: { value: Choix; label: string; color?: string }[] = [
  { value: '0', label: 'Absent' },
  { value: '1', label: 'Demi', color: colors.warning },
  { value: '2', label: 'Journée', color: colors.success },
];

/**
 * The day's attendance: one tap per employee (absent, demi-journée, journée),
 * saved at once. Opened from the "+ Pointage" widget it ends with "Terminé",
 * which closes it like the quick-add screens (see useFermeture).
 */
export function PointageScreen({ navigation, route }: Props) {
  const [date, setDate] = useState(route.params?.date ?? todayIso());
  const jour = usePointagesJour(date);
  const pointer = useSetPointage();
  const tous = usePointerTous();
  const depuisWidget = route.params?.depuis === 'widget';
  const fermer = useFermeture(depuisWidget, false);

  if (jour.isPending) {
    return <Loading />;
  }
  const data = jour.data ?? [];
  const totalMillimes = gagne(data.reduce((somme, ligne) => somme + ligne.tauxMillimes * ligne.demi, 0));
  const nbAbsents = data.filter((ligne) => ligne.demi === 0).length;
  const nbPresents = data.length - nbAbsents;
  const erreur = jour.error ?? pointer.error ?? tous.error;

  return (
    <View style={surfaces.screen}>
      <FlatList
        data={data}
        keyExtractor={(ligne) => String(ligne.employeId)}
        renderItem={({ item }) => (
          <Ligne ligne={item} onChange={(demi) => pointer.mutate({ employeId: item.employeId, date, demi })} />
        )}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={surfaces.listContent}
        ListHeaderComponent={
          <View style={surfaces.listHeader}>
            <DateField label="Jour" value={date} onChange={setDate} />
            {erreur ? <ErrorText message={errorMessage(erreur)} /> : null}
            {nbAbsents > 0 ? (
              <BigButton icon="check-all" variant="secondary" label="Tout le monde est venu" onPress={() => tous.mutate(date)} disabled={tous.isPending} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="account-group-outline"
            title="Personne à pointer"
            message="Ajoutez d'abord vos employés."
            action={{ label: 'Ajouter un employé', icon: 'account-plus-outline', onPress: () => navigation.navigate('EmployeForm', {}) }}
          />
        }
      />
      <ScreenFooter>
        <StatLine strong label="Total du jour" value={formatDinars(totalMillimes)} />
        {depuisWidget ? (
          <BigButton
            icon="check-bold"
            label="Terminé"
            onPress={() => fermer(`Pointage du ${formatDateFr(date)} : ${nbPresents} présent${nbPresents > 1 ? 's' : ''} sur ${data.length}.`)}
          />
        ) : null}
      </ScreenFooter>
    </View>
  );
}

function Ligne({ ligne, onChange }: { ligne: PointageJour; onChange: (demi: Presence) => void }) {
  return (
    <View style={[surfaces.row, styles.ligne]}>
      <View>
        <Text style={type.bodyStrong}>{ligne.nom}</Text>
        <Text style={type.muted}>
          {[ligne.poste, `${formatDinars(ligne.tauxMillimes)} par jour`].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <SegmentedSwitch options={CHOIX} value={String(ligne.demi) as Choix} onChange={(valeur) => onChange(Number(valeur) as Presence)} />
    </View>
  );
}

const styles = StyleSheet.create({
  ligne: { gap: spacing.sm },
});
