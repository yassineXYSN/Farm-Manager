import { useNavigation } from '@react-navigation/native';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import { ListSeparator, Panel, Tag, surfaces } from '../../components/ui';
import type { EmployeResume } from '../../db/employes';
import { plural } from '../../db/validate';
import { colors, fonts, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { errorMessage } from '../../utils/errors';
import { resteLibelle } from './employeForm';
import { useEmployes } from './queries';

/** Personnel: each employee with what he is still owed; the day's attendance is one button away. */
export function EmployesScreen() {
  const navigation = useNavigation();
  const employes = useEmployes();

  if (employes.isPending) {
    return <Loading />;
  }
  const data = employes.data ?? [];
  const aPayer = data.reduce((somme, employe) => somme + Math.max(employe.resteMillimes, 0), 0);

  return (
    <View style={surfaces.screen}>
      <FlatList
        data={data}
        keyExtractor={(employe) => String(employe.id)}
        renderItem={({ item }) => <EmployeRow employe={item} onPress={() => navigation.navigate('EmployeDetail', { employeId: item.id })} />}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={surfaces.listContent}
        refreshControl={
          <RefreshControl refreshing={employes.isRefetching} onRefresh={() => employes.refetch()} colors={[colors.text]} progressBackgroundColor={colors.accent} />
        }
        ListHeaderComponent={
          <View style={surfaces.listHeader}>
            {employes.isError ? <ErrorText message={errorMessage(employes.error)} /> : null}
            {data.length > 0 ? (
              <Panel>
                <Text style={type.caption}>À payer en tout</Text>
                <Text style={styles.total}>{formatDinars(aPayer)}</Text>
                <Text style={type.caption}>{plural(data.filter((employe) => employe.actif).length, 'employé')} en activité</Text>
              </Panel>
            ) : null}
          </View>
        }
        // An empty state under a loading error would claim there is nothing.
        ListEmptyComponent={
          employes.isError ? null : (
            <EmptyState
              icon="account-group-outline"
              title="Aucun employé"
              message="Ajoutez vos ouvriers avec leur salaire par jour, pointez leur présence chaque jour, et l'application calcule ce qu'il reste à leur payer."
              action={{ label: 'Ajouter un employé', onPress: () => navigation.navigate('EmployeForm', {}) }}
            />
          )
        }
      />
      <ScreenFooter>
        <BigButton icon="clipboard-check-outline" label="Pointage du jour" onPress={() => navigation.navigate('Pointage')} disabled={data.length === 0} />
        <BigButton icon="account-plus-outline" variant="secondary" label="Nouvel employé" onPress={() => navigation.navigate('EmployeForm', {})} />
      </ScreenFooter>
    </View>
  );
}

function EmployeRow({ employe, onPress }: { employe: EmployeResume; onPress: () => void }) {
  const reste = resteLibelle(employe.resteMillimes);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [surfaces.row, styles.row, pressed && surfaces.rowPressed]}>
      <View style={styles.left}>
        <Text style={[type.bodyStrong, !employe.actif && styles.parti]} numberOfLines={1}>
          {employe.nom}
        </Text>
        <Text style={type.muted} numberOfLines={1}>
          {[employe.poste, `${formatDinars(employe.salaireJourMillimes)} par jour`].filter(Boolean).join(' · ')}
        </Text>
        {employe.actif ? null : <Tag label="Ne travaille plus" />}
      </View>
      <View style={styles.right}>
        {reste.ton === 'quitte' ? (
          <Tag tone="success" icon="check" label="À jour" />
        ) : (
          <>
            <Text style={type.caption}>{reste.libelle}</Text>
            <Amount millimes={reste.millimes} kind="solde" style={[styles.reste, reste.ton === 'avance' && { color: colors.warning }]} />
          </>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  total: { fontFamily: fonts.condensedHeavy, fontSize: 36, lineHeight: 40, color: colors.text, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  left: { flex: 1, gap: 2, alignItems: 'flex-start' },
  parti: { color: colors.textMuted },
  right: { alignItems: 'flex-end', maxWidth: '45%' },
  reste: { fontFamily: fonts.condensedHeavy, fontSize: 24, lineHeight: 28 },
});
