import { useNavigation } from '@react-navigation/native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { colors, spacing, type } from '../../theme';
import { carte } from '../sauvegarde/styles';
import { ExportCard } from '../sauvegarde/ExportCard';
import { SauvegardeCard } from '../sauvegarde/SauvegardeCard';
import { WidgetsCard } from '../../widgets/WidgetsCard';
import { BarreCard } from './BarreCard';
import { RappelsCard } from './RappelsCard';
import { useDatabaseCheck } from './useDatabaseCheck';

export function ParametresScreen() {
  const check = useDatabaseCheck();
  const navigation = useNavigation();

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* First: the only copy of his data is on this phone until he exports it. */}
      <SauvegardeCard />
      <WidgetsCard />
      <ExportCard />
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Importer depuis Excel</Text>
        <Text style={styles.muted}>
          Reprenez les caisses de votre classeur Excel : chaque feuille devient une caisse, avec ses opérations.
        </Text>
        <BigButton
          icon="microsoft-excel"
          variant="secondary"
          label="Importer un fichier Excel"
          onPress={() => navigation.navigate('ImportExcel')}
        />
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Rubriques</Text>
        <Text style={styles.muted}>Renommez, fusionnez ou supprimez les rubriques des caisses.</Text>
        <BigButton
          icon="tag-multiple-outline"
          variant="secondary"
          label="Gérer les rubriques"
          onPress={() => navigation.navigate('Rubriques')}
        />
      </View>
      <BarreCard />
      <RappelsCard />
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Base de données</Text>
        <Text style={styles.muted}>
          Toutes les données restent sur ce téléphone. Ce test vérifie qu'elles s'enregistrent correctement.
        </Text>
        <BigButton
          icon="database-check-outline"
          variant="secondary"
          label={check.isPending ? 'Vérification…' : 'Vérifier la base de données'}
          onPress={() => check.mutate()}
          disabled={check.isPending}
        />
        {check.isSuccess && (
          <View style={styles.result}>
            <Text style={styles.ok}>Base de données OK</Text>
            <Text style={styles.line}>Écriture et lecture réussies (n° {check.data.roundTrip.id})</Text>
            <Text style={styles.line}>
              {check.data.roundTrip.totalPings > 1
                ? `${check.data.roundTrip.totalPings} vérifications enregistrées sur ce téléphone`
                : `${check.data.roundTrip.totalPings} vérification enregistrée sur ce téléphone`}
            </Text>
            <Text style={styles.line}>
              Contrôle des calculs : {check.data.checks.filter((c) => c.ok).length}/{check.data.checks.length} réussis
            </Text>
            {check.data.checks
              .filter((c) => !c.ok)
              .map((c) => (
                <Text key={c.label} style={styles.error}>
                  Échec : {c.label} — {c.detail}
                </Text>
              ))}
            <Text style={styles.muted}>
              Schéma v{check.data.info.schemaVersion} · {check.data.info.nbRubriques} rubriques · SQLite{' '}
              {check.data.roundTrip.sqliteVersion}
            </Text>
          </View>
        )}
        {check.isError && <Text style={styles.error}>Erreur : {check.error.message}</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  card: carte.card,
  cardTitle: carte.title,
  muted: carte.muted,
  result: { gap: spacing.xs },
  ok: carte.ok,
  line: { ...type.body },
  error: { ...type.body, color: colors.danger },
});
