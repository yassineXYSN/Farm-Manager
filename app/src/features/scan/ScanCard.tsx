import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { Chip } from '../../components/Chip';
import { ErrorText } from '../../components/ErrorText';
import { colors, fontSize, radius, spacing } from '../../theme';
import type { SourceScan } from './lecture';

interface Props {
  onScan: (source: SourceScan) => void;
  enCours: SourceScan | null;
  erreur?: string;
  /** After a first scan: only the buttons to scan another. */
  compact?: boolean;
}

/** "Scanner une facture": the document scanner, a photo from the gallery, or a PDF. */
export function ScanCard({ onScan, enCours, erreur, compact }: Props) {
  const reading = enCours !== null;
  return (
    <View style={[styles.card, compact && styles.compact]}>
      {compact ? null : (
        <>
          <Text style={styles.title}>Scanner une facture</Text>
          <Text style={styles.muted}>
            Le téléphone lit la date, la valeur, le n° de bon de livraison et le fournisseur. Vous vérifiez avant
            d'enregistrer.
          </Text>
        </>
      )}
      {reading ? (
        <View style={styles.reading} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.readingText}>Lecture de la facture…</Text>
        </View>
      ) : compact ? (
        <View style={styles.chips}>
          <Chip icon="line-scan" label="Scanner une autre" onPress={() => onScan('scanner')} />
          <Chip icon="image-outline" label="Depuis la galerie" onPress={() => onScan('galerie')} />
          <Chip icon="file-pdf-box" label="Fichier PDF" onPress={() => onScan('pdf')} />
        </View>
      ) : (
        <>
          <BigButton icon="line-scan" label="Scanner la facture" onPress={() => onScan('scanner')} />
          <View style={styles.chips}>
            <Chip icon="image-outline" label="Depuis la galerie" onPress={() => onScan('galerie')} />
            <Chip icon="file-pdf-box" label="Fichier PDF" onPress={() => onScan('pdf')} />
          </View>
        </>
      )}
      {erreur ? <ErrorText message={erreur} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.primary,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
    gap: spacing.md,
  },
  compact: { borderColor: colors.border },
  title: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  muted: { fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  reading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  readingText: { fontSize: fontSize.body, color: colors.text },
});
