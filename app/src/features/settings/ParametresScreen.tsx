import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { colors, fontSize, radius, spacing } from '../../theme';
import { useDatabaseCheck } from './useDatabaseCheck';

export function ParametresScreen() {
  const check = useDatabaseCheck();

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Base de données</Text>
        <Text style={styles.muted}>
          Toutes les données restent sur ce téléphone. Ce test vérifie qu'elles s'enregistrent correctement.
        </Text>
        <BigButton
          icon="database-check-outline"
          label={check.isPending ? 'Vérification…' : 'Vérifier la base de données'}
          onPress={() => check.mutate()}
          disabled={check.isPending}
        />
        {check.isSuccess && (
          <View style={styles.result}>
            <Text style={styles.ok}>Base de données OK</Text>
            <Text style={styles.line}>Écriture et lecture réussies (n° {check.data.id})</Text>
            <Text style={styles.line}>
              {check.data.totalPings} vérification(s) enregistrée(s) sur ce téléphone
            </Text>
            <Text style={styles.muted}>SQLite {check.data.sqliteVersion}</Text>
          </View>
        )}
        {check.isError && <Text style={styles.error}>Erreur : {check.error.message}</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
    gap: spacing.md,
  },
  cardTitle: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  muted: { fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21 },
  result: { gap: spacing.xs },
  ok: { fontSize: fontSize.body, fontWeight: '700', color: colors.success },
  line: { fontSize: fontSize.body, color: colors.text },
  error: { fontSize: fontSize.body, color: colors.danger },
});
