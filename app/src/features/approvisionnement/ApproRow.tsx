import { MaterialCommunityIcons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { surfaces, Tag } from '../../components/ui';
import type { ApprovisionnementLigne } from '../../db/approvisionnement';
import { colors, fonts, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatDateFr } from '../../utils/dates';
import { statutCreditLabel } from '../credits/messages';
import { formatQuantite } from './approForm';

interface Props {
  item: ApprovisionnementLigne;
  onPress: (id: number) => void;
}

/** One purchase: what, how much, from whom, the bon de livraison, and what is still owed. */
export const ApproRow = memo(function ApproRow({ item, onPress }: Props) {
  const credit = item.montantCreditMillimes > 0;
  const paye = item.creditStatut === 'solde';
  const quantite = item.quantite === null ? '' : ` · ${formatQuantite(item.quantite)}${item.unite ? ` ${item.unite}` : ''}`;
  const origine = [item.fournisseurNom, item.numBonLivraison ? `BL n° ${item.numBonLivraison}` : null, item.caisseNom ? `Caisse ${item.caisseNom}` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={() => onPress(item.id)}
      accessibilityRole="button"
      style={({ pressed }) => [surfaces.row, pressed && surfaces.rowPressed]}
    >
      <View style={styles.line}>
        <Text style={styles.date}>{formatDateFr(item.date)}</Text>
        {item.photoUri ? (
          <MaterialCommunityIcons name="paperclip" size={17} color={colors.textMuted} accessibilityLabel="Photo jointe" />
        ) : null}
        <Text style={styles.valeur}>{formatDinars(item.valeurMillimes)}</Text>
      </View>
      <Text style={styles.produit} numberOfLines={1}>
        {item.produit}
        {quantite}
      </Text>
      {origine ? (
        <Text style={type.muted} numberOfLines={1}>
          {origine}
        </Text>
      ) : null}
      <View style={styles.tags}>
        {credit ? (
          <Tag
            tone={paye ? 'neutral' : 'warning'}
            icon={paye ? 'check' : 'clock-outline'}
            label={`dont ${formatDinars(item.montantCreditMillimes)} à crédit${item.creditStatut ? ` — ${statutCreditLabel(item.creditStatut)}` : ''}`}
          />
        ) : (
          <Tag label="Comptant" icon="cash" />
        )}
      </View>
      {item.note ? (
        <Text style={styles.note} numberOfLines={1}>
          {item.note}
        </Text>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  date: { ...type.caption, fontFamily: fonts.semibold, fontVariant: ['tabular-nums'] },
  valeur: { ...type.amount, flex: 1, textAlign: 'right', fontSize: 22, lineHeight: 26 },
  produit: { ...type.bodyStrong },
  tags: { flexDirection: 'row', marginTop: 4 },
  note: { ...type.muted, fontStyle: 'italic' },
});
