import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { TextField } from '../../components/TextField';
import type { BilanGlobal, LigneBilan } from '../../db/bilanGlobal';
import type { RootStackParamList } from '../../navigation/types';
import { colors, fonts, fontSize, radii, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { errorMessage } from '../../utils/errors';
import { useAssocies, useBilanGlobal, useSaveAssocies } from './queries';

/**
 * The analysis at the foot of his "Alimentation caisse" sheet, block by block
 * in his order: what was put in, the dépenses of the project caisses, the
 * reste, the caisses à part, and each partner's share.
 */
export function BilanGlobalScreen({ route }: NativeStackScreenProps<RootStackParamList, 'BilanGlobal'>) {
  const bilan = useBilanGlobal(route.params?.caisseId);
  const bottomInset = useSafeAreaInsets().bottom;
  if (bilan.isPending) {
    return <Loading />;
  }
  if (!bilan.data) {
    return (
      <EmptyState
        icon="scale-balance"
        title="Pas de caisse globale"
        message="Modifiez la caisse où vous notez l'argent mis dans l'exploitation (« Alimentation caisse ») et activez « Caisse globale »."
      />
    );
  }
  const b = bilan.data;
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + bottomInset }]} keyboardShouldPersistTaps="handled">
      {bilan.isError ? <ErrorText message={errorMessage(bilan.error)} /> : null}
      <Bloc titre="Alimentation caisse" colonne="Montant" lignes={b.alimentation} total={['Total', b.totalAlimentationMillimes]} vide="Aucune entrée dans cette caisse." />
      <Bloc titre="Dépenses des caisses" colonne="Montant" lignes={b.depenses} total={['Total', b.totalDepensesMillimes]} vide="Aucune caisse rattachée." />
      <Bloc
        titre="Reste"
        lignes={[
          { nom: 'Alimentation', millimes: b.totalAlimentationMillimes },
          { nom: 'Dépenses', millimes: -b.totalDepensesMillimes },
        ]}
        total={['Reste', b.resteMillimes]}
      />
      {b.caissesAPart.length > 0 ? (
        <Bloc
          titre="Caisses à part"
          lignes={[{ nom: 'Reste', millimes: b.resteMillimes }, ...b.caissesAPart.map((l) => ({ nom: l.nom, millimes: -l.millimes }))]}
          total={['Total caisses', b.totalCaissesMillimes]}
        />
      ) : null}
      <Associes bilan={b} />
    </ScrollView>
  );
}

function Bloc({
  titre,
  colonne,
  lignes,
  total,
  vide,
}: {
  titre: string;
  colonne?: string;
  lignes: LigneBilan[];
  total: [string, number];
  vide?: string;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.ligne}>
        <Text style={styles.titre}>{titre}</Text>
        {colonne ? <Text style={styles.colonne}>{colonne}</Text> : null}
      </View>
      {lignes.length === 0 && vide ? <Text style={type.muted}>{vide}</Text> : null}
      {lignes.map((l) => (
        <View key={l.nom} style={styles.ligne}>
          <Text style={styles.nom}>{l.nom}</Text>
          <Text style={[styles.montant, l.millimes < 0 && styles.negatif]}>{formatDinars(l.millimes)}</Text>
        </View>
      ))}
      <View style={[styles.ligne, styles.total]}>
        <Text style={styles.nomTotal}>{total[0]}</Text>
        <Text style={[styles.montantTotal, total[1] < 0 && styles.negatif]}>{formatDinars(total[1])}</Text>
      </View>
    </View>
  );
}

/** The partners: named once here, then each one's apport, bénéfice and total. */
function Associes({ bilan }: { bilan: BilanGlobal }) {
  const associes = useAssocies();
  const save = useSaveAssocies();
  const [texte, setTexte] = useState('');
  useEffect(() => {
    if (associes.data) {
      setTexte(associes.data.join('\n'));
    }
  }, [associes.data]);

  return (
    <>
      {bilan.associes.length > 0 ? (
        <>
          <Bloc
            titre="Bénéfice à partager"
            lignes={[
              { nom: 'Solde recette après remboursement', millimes: bilan.recetteApresRemboursementMillimes },
              { nom: 'Dépenses', millimes: -bilan.totalDepensesMillimes },
            ]}
            total={['Bénéfices', bilan.beneficesMillimes]}
          />
          {bilan.associes.map((a) => (
            <View key={a.nom} style={styles.card}>
              <Text style={styles.titre}>Part de {a.nom}</Text>
              <View style={styles.ligne}>
                <Text style={styles.nom}>Dépenses (mis dans la caisse)</Text>
                <Text style={styles.montant}>{formatDinars(a.apportMillimes)}</Text>
              </View>
              <View style={styles.ligne}>
                <Text style={styles.nom}>Bénéfice</Text>
                <Text style={[styles.montant, a.beneficeMillimes < 0 && styles.negatif]}>{formatDinars(a.beneficeMillimes)}</Text>
              </View>
              <View style={[styles.ligne, styles.total]}>
                <Text style={styles.nomTotal}>Total</Text>
                <Text style={[styles.montantTotal, a.totalMillimes < 0 && styles.negatif]}>{formatDinars(a.totalMillimes)}</Text>
              </View>
            </View>
          ))}
        </>
      ) : null}
      <View style={styles.card}>
        <Text style={styles.titre}>Associés</Text>
        <Text style={type.muted}>
          Un nom par ligne (ex. : Amine Chtourou). Ce qu'un associé met dans la caisse est retrouvé par son prénom dans
          « apporteur », et le bénéfice est partagé à parts égales.
        </Text>
        <TextField label="Noms des associés" value={texte} onChangeText={setTexte} multiline placeholder={'Amine Chtourou\nAbouda Chtourou'} />
        {save.error ? <ErrorText message={errorMessage(save.error)} /> : null}
        <BigButton
          icon="content-save-outline"
          variant="secondary"
          label={save.isPending ? 'Enregistrement…' : 'Enregistrer les associés'}
          onPress={() => save.mutate(texte.split('\n'))}
          disabled={save.isPending}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  ligne: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.md },
  titre: { fontFamily: fonts.condensedBold, fontSize: fontSize.title, color: colors.text, flexShrink: 1 },
  colonne: { ...type.caption },
  nom: { ...type.body, flex: 1 },
  montant: { ...type.amount },
  negatif: { color: colors.danger },
  total: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm },
  nomTotal: { ...type.bodyStrong, flex: 1 },
  montantTotal: { fontFamily: fonts.condensedHeavy, fontSize: 24, lineHeight: 28, color: colors.text, fontVariant: ['tabular-nums'] },
});
