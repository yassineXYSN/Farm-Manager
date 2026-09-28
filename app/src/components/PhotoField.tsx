import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '../theme';
import { estPdf } from '../utils/documents';
import { errorMessage } from '../utils/errors';
import { pagesDuPdf } from '../utils/pdf';
import { documentPresent, pickPhoto } from '../utils/photos';
import { Chip } from './Chip';
import { DocumentViewer } from './DocumentViewer';

interface Props {
  label: string;
  /** The document on the form: a saved one, a freshly picked cache URI, or null. A photo, or a PDF from a scan. */
  value: string | null;
  onChange: (uri: string | null) => void;
  /** A PDF's pages already rendered (just scanned): shown without rendering them again. */
  apercus?: string[];
}

/** Pages of a PDF rendered for viewing: the first ones only, as for reading. */
const PAGES_AFFICHEES = 3;

/**
 * An optional photo (a receipt, a bon de livraison): take it or pick it,
 * see it full screen, remove it. A PDF document (from a scan) shows as a
 * tile and opens on its pages. The file itself is only copied when the form
 * is saved (see saveWithPhoto).
 */
export function PhotoField({ label, value, onChange, apercus }: Props) {
  const [viewerOpen, setViewerOpen] = useState(false);
  const [pdfPages, setPdfPages] = useState<{ uri: string; pages: string[] } | null>(null);
  const [pdfError, setPdfError] = useState<string>();
  const pdf = value !== null && estPdf(value);
  // A backup carries no photos: restored on another phone, the entry keeps a reference to a file not here.
  const absent = useMemo(() => value !== null && !documentPresent(value), [value]);
  const pages = !value ? [] : !pdf ? [value] : apercus?.length ? apercus : pdfPages?.uri === value ? pdfPages.pages : [];

  const take = async (source: 'camera' | 'galerie') => {
    const uri = await pickPhoto(source);
    if (uri) {
      onChange(uri);
    }
  };

  const open = async () => {
    setViewerOpen(true);
    if (!value || !pdf || pages.length > 0) {
      return;
    }
    setPdfError(undefined);
    try {
      setPdfPages({ uri: value, pages: await pagesDuPdf(value, PAGES_AFFICHEES) });
    } catch (error) {
      setPdfError(`Impossible d'afficher ce PDF. ${errorMessage(error)}`);
    }
  };

  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      {value && absent ? (
        <View style={styles.photoRow}>
          <View style={[styles.thumbnail, styles.pdfTile]} accessibilityLabel={pdf ? 'Document absent de ce téléphone' : 'Photo absente de ce téléphone'}>
            <MaterialCommunityIcons name="image-off-outline" size={40} color={colors.textMuted} />
            <Text style={styles.pdfLabel}>{pdf ? 'Document absent de ce téléphone' : 'Photo absente de ce téléphone'}</Text>
          </View>
          <Chip icon="close" label={pdf ? 'Retirer le document' : 'Retirer la photo'} onPress={() => onChange(null)} />
        </View>
      ) : value ? (
        <View style={styles.photoRow}>
          <Pressable
            onPress={open}
            accessibilityRole="imagebutton"
            accessibilityLabel={pdf ? 'Voir le document PDF' : 'Voir la photo en grand'}
          >
            {pdf ? (
              <View style={[styles.thumbnail, styles.pdfTile]}>
                <MaterialCommunityIcons name="file-pdf-box" size={48} color={colors.danger} />
                <Text style={styles.pdfLabel}>Document PDF</Text>
              </View>
            ) : (
              <Image source={{ uri: value }} style={styles.thumbnail} />
            )}
          </Pressable>
          <Chip icon="close" label={pdf ? 'Retirer le document' : 'Retirer la photo'} onPress={() => onChange(null)} />
        </View>
      ) : null}
      <View style={styles.chips}>
        <Chip icon="camera-outline" label={value ? 'Reprendre' : 'Appareil photo'} onPress={() => take('camera')} />
        <Chip icon="image-outline" label="Galerie" onPress={() => take('galerie')} />
      </View>

      <DocumentViewer
        visible={viewerOpen}
        pages={pages}
        loading={pdf && pages.length === 0 && !pdfError}
        error={pdfError}
        onClose={() => setViewerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  label: { fontSize: fontSize.label, fontWeight: '600', color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumbnail: { width: 120, height: 160, borderRadius: radius, backgroundColor: colors.border },
  pdfTile: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pdfLabel: { fontSize: fontSize.label, color: colors.text, textAlign: 'center' },
});
