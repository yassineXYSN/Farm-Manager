import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { Chip } from '../../components/Chip';
import { ErrorText } from '../../components/ErrorText';
import { colors, fonts, fontSize, radii, spacing } from '../../theme';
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
          <ActivityIndicator color={colors.text} />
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
          {/* Ink, not yellow: the yellow is the form's Enregistrer. */}
          <BigButton compact variant="ink" icon="line-scan" label="Scanner la facture" onPress={() => onScan('scanner')} />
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
    borderColor: colors.text,
    borderWidth: 2,
    borderRadius: radii.lg,
    padding: spacing.md - 4,
    gap: spacing.sm,
  },
  compact: { borderColor: colors.border },
  title: { fontFamily: fonts.condensedBold, fontSize: 19, lineHeight: 22, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  reading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  readingText: { fontFamily: fonts.regular, fontSize: fontSize.body, color: colors.text },
});
