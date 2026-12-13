import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useLayoutEffect, useState } from 'react';
import { FlatList, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { BigButton } from '../../components/BigButton';
import { ErrorText } from '../../components/ErrorText';
import { HeaderIconButton } from '../../components/HeaderIconButton';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import { ListSeparator, Panel, SectionTitle, StatLine, Tag, surfaces } from '../../components/ui';
import { gagne, type EmployeResume, type PointageMois, type Versement } from '../../db/employes';
import type { RootStackParamList } from '../../navigation/types';
import { colors, fonts, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatDateFr, formatMois, todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { decalerMois, moisDe, resteLibelle } from './employeForm';
import { useEmploye, usePointagesMois, useVersements } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'EmployeDetail'>;

/** One employee: what he is owed, his month of attendance, his payments, and the buttons to pay him. */
export function EmployeDetailScreen({ navigation, route }: Props) {
  const { employeId } = route.params;
  const [mois, setMois] = useState(moisDe(todayIso()));
  const employe = useEmploye(employeId);
  const pointages = usePointagesMois(employeId, mois);
  const versements = useVersements(employeId);
  const isFocused = useIsFocused();

  useLayoutEffect(() => {
    navigation.setOptions({
      title: employe.data?.nom ?? 'Employé',
      headerRight: () => (
        <HeaderIconButton icon="pencil-outline" label="Modifier ou supprimer l'employé" onPress={() => navigation.navigate('EmployeForm', { employeId })} />
      ),
    });
  }, [navigation, employe.data?.nom, employeId]);

  // Deleted from its form while this screen was open underneath.
  useEffect(() => {
    if (isFocused && employe.data === null) {
      navigation.navigate('Employes');
    }
  }, [isFocused, employe.data, navigation]);

  if (employe.isPending || pointages.isPending || versements.isPending) {
    return <Loading />;
  }
  const erreur = employe.error ?? pointages.error ?? versements.error;

  return (
    <View style={surfaces.screen}>
      <FlatList
        data={versements.data ?? []}
        keyExtractor={(v) => String(v.id)}
        renderItem={({ item }) => (
          <VersementRow versement={item} onPress={() => navigation.navigate('VersementForm', { employeId, versementId: item.id })} />
        )}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={surfaces.listContent}
        ListHeaderComponent={
          <View style={surfaces.listHeader}>
            {erreur ? <ErrorText message={errorMessage(erreur)} /> : null}
            {employe.data ? <Resume employe={employe.data} /> : null}
            <Mois
              mois={mois}
              onMois={setMois}
              pointages={pointages.data ?? []}
              onJour={(date) => navigation.navigate('Pointage', { date })}
            />
            <SectionTitle title="Paiements" />
            {(versements.data ?? []).length === 0 ? <Text style={type.muted}>Aucun paiement pour le moment.</Text> : null}
          </View>
        }
      />
      <ScreenFooter>
        <BigButton icon="cash-check" label="Payer le salaire" onPress={() => navigation.navigate('VersementForm', { employeId, type: 'salaire' })} />
        <BigButton icon="cash-fast" variant="secondary" label="Donner une avance" onPress={() => navigation.navigate('VersementForm', { employeId, type: 'avance' })} />
      </ScreenFooter>
    </View>
  );
}

function Resume({ employe }: { employe: EmployeResume }) {
  const reste = resteLibelle(employe.resteMillimes);
  return (
    <Panel style={styles.resume}>
      <Text style={type.caption}>{reste.libelle}</Text>
      <Amount millimes={reste.millimes} kind="solde" style={[styles.reste, reste.ton === 'avance' && { color: colors.warning }]} />
      <StatLine label="Salaire par jour" value={formatDinars(employe.salaireJourMillimes)} />
      <StatLine label="Gagné en tout" value={formatDinars(employe.gagneMillimes)} />
      <StatLine label="Déjà payé" value={formatDinars(employe.verseMillimes)} />
      {employe.actif ? null : <Tag label="Ne travaille plus" />}
      {employe.telephone ? (
        <BigButton icon="phone" variant="secondary" label={`Appeler ${employe.telephone}`} onPress={() => void Linking.openURL(`tel:${employe.telephone}`)} />
      ) : null}
    </Panel>
  );
}

const nomJour = (demi: 1 | 2) => (demi === 2 ? 'Journée' : 'Demi-journée');

function Mois({
  mois,
  onMois,
  pointages,
  onJour,
}: {
  mois: string;
  onMois: (mois: string) => void;
  pointages: PointageMois[];
  onJour: (date: string) => void;
}) {
  const demis = pointages.reduce((somme, p) => somme + p.demi, 0);
  const gain = gagne(pointages.reduce((somme, p) => somme + p.tauxMillimes * p.demi, 0));
  return (
    <Panel style={styles.mois}>
      <View style={styles.navMois}>
        <HeaderIconButton icon="chevron-left" label="Mois précédent" onPress={() => onMois(decalerMois(mois, -1))} />
        <Text style={type.title} accessibilityRole="header">
          {formatMois(mois)}
        </Text>
        <HeaderIconButton icon="chevron-right" label="Mois suivant" onPress={() => onMois(decalerMois(mois, 1))} />
      </View>
      <StatLine strong label={`${demis / 2} jour${demis > 2 ? 's' : ''} travaillé${demis > 2 ? 's' : ''}`.replace('.', ',')} value={formatDinars(gain)} />
      {pointages.length === 0 ? <Text style={type.muted}>Aucun jour pointé ce mois-ci.</Text> : null}
      {pointages.map((p) => (
        <Pressable key={p.date} onPress={() => onJour(p.date)} accessibilityRole="button" style={({ pressed }) => [styles.jour, pressed && surfaces.rowPressed]}>
          <Text style={type.body}>{formatDateFr(p.date)}</Text>
          <Text style={type.muted}>{nomJour(p.demi)}</Text>
        </Pressable>
      ))}
    </Panel>
  );
}

function VersementRow({ versement, onPress }: { versement: Versement; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [surfaces.row, styles.versement, pressed && surfaces.rowPressed]}>
      <View style={styles.left}>
        <Text style={type.bodyStrong}>{formatDateFr(versement.date)}</Text>
        <Text style={type.muted} numberOfLines={1}>
          {versement.type === 'avance' ? 'Avance' : 'Salaire'}
          {versement.caisseNom ? ` · caisse ${versement.caisseNom}` : ''}
          {versement.note ? ` · ${versement.note}` : ''}
        </Text>
      </View>
      <Amount millimes={versement.montantMillimes} kind="depense" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  resume: { gap: spacing.xs },
  reste: { fontFamily: fonts.condensedHeavy, fontSize: 40, lineHeight: 44 },
  mois: { gap: spacing.xs },
  navMois: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  jour: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm, minHeight: 44, alignItems: 'center' },
  versement: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  left: { flex: 1, gap: 2 },
});
