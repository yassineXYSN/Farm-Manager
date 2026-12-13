import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import type { Classement as ClassementData, Part } from '../../db/stats';
import { colors, fonts, fontSize, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatPart } from './format';

interface Props<T extends Part> {
  classement: ClassementData<T>;
  /** The bars' colour: money in or money out. */
  couleur: string;
  /** Name of the row without one: "Sans rubrique", "Sans fournisseur". */
  sansNom?: string;
  /** What a row counts: "2 opérations", "1 crédit". */
  compte: (nb: number) => string;
  /** The folded rows: "3 autres rubriques". */
  autres: (nbLignes: number) => string;
  /** Said when there is no row at all. */
  vide: string;
  enRetard?: (ligne: T) => boolean;
}

/** Rows largest first, each with its amount, a bar for its size and its share of the total. */
export function Classement<T extends Part>({ classement, couleur, sansNom, compte, autres, vide, enRetard }: Props<T>) {
  if (classement.lignes.length === 0) {
    return <Text style={styles.vide}>{vide}</Text>;
  }
  return (
    <View style={styles.liste}>
      {classement.lignes.map((ligne) => (
        <Ligne
          key={ligne.cle}
          nom={ligne.nom ?? sansNom ?? '—'}
          sansNom={ligne.nom === null}
          totalMillimes={ligne.totalMillimes}
          part={ligne.part}
          echelle={ligne.echelle}
          detail={compte(ligne.nb)}
          retard={enRetard?.(ligne) ?? false}
          couleur={couleur}
        />
      ))}
      {classement.autres ? (
        <Ligne
          nom={autres(classement.autres.nbLignes)}
          sansNom
          totalMillimes={classement.autres.totalMillimes}
          part={classement.autres.part}
          echelle={classement.autres.echelle}
          detail={compte(classement.autres.nb)}
          retard={false}
          couleur={couleur}
        />
      ) : null}
    </View>
  );
}

interface LigneProps {
  nom: string;
  /** In italics: not a real name ("Sans rubrique", "Autres…"). */
  sansNom: boolean;
  totalMillimes: number;
  part: number;
  echelle: number;
  detail: string;
  retard: boolean;
  couleur: string;
}

function Ligne({ nom, sansNom, totalMillimes, part, echelle, detail, retard, couleur }: LigneProps) {
  return (
    <View style={styles.ligne}>
      <View style={styles.haut}>
        <Text style={[styles.nom, sansNom && styles.sansNom]} numberOfLines={2}>
          {nom}
        </Text>
        <Text style={styles.montant}>{formatDinars(totalMillimes)}</Text>
      </View>
      <View style={styles.barreLigne}>
        <View style={styles.piste}>
          {/* A share too small to see still gets a sliver of bar. */}
          <View style={[styles.barre, { width: `${Math.max(echelle * 100, 1)}%`, backgroundColor: couleur }]} />
        </View>
        <Text style={styles.part}>{formatPart(part)}</Text>
      </View>
      <View style={styles.bas}>
        <Text style={styles.detail}>{detail}</Text>
        {retard ? (
          <View style={styles.retard}>
            <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.danger} />
            <Text style={styles.retardTexte}>En retard</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  liste: { gap: spacing.md },
  vide: { fontFamily: fonts.regular, fontSize: fontSize.body, color: colors.textMuted, lineHeight: 24 },
  ligne: { gap: spacing.xs },
  haut: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  nom: { fontFamily: fonts.semibold, flex: 1, fontSize: fontSize.body, color: colors.text },
  sansNom: { fontFamily: fonts.regular, fontStyle: 'italic' },
  montant: { fontFamily: fonts.condensedBold, fontSize: 19, color: colors.text, fontVariant: ['tabular-nums'] },
  barreLigne: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  piste: { flex: 1, height: 10 },
  barre: { height: 10, borderRadius: 4 },
  part: { fontFamily: fonts.regular, width: 52, textAlign: 'right', fontSize: fontSize.label, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  bas: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  detail: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.textMuted },
  retard: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  retardTexte: { fontFamily: fonts.bold, fontSize: fontSize.label, color: colors.danger },
});
