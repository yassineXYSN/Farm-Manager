import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { Chip } from '../../components/Chip';
import { DocumentViewer } from '../../components/DocumentViewer';
import { colors, fontSize, spacing } from '../../theme';
import type { ScanResultat } from './lecture';

/** How tall the pinned page is: enough to read a line, leaving the form room above the keyboard. */
const HAUTEUR = 190;

/**
 * The scanned document, pinned above the purchase form so every field can be
 * checked against it: scroll the page here, tap it to zoom full screen, or
 * fold it away.
 */
export function DocumentPanel({ scan }: { scan: ScanResultat }) {
  const [visible, setVisible] = useState(true);
  const [page, setPage] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const width = useWindowDimensions().width;
  const uri = scan.apercus[Math.min(page, scan.apercus.length - 1)];

  useEffect(() => {
    setPage(0);
    setVisible(true);
  }, [scan]);

  useEffect(() => {
    let alive = true;
    setRatio(null);
    if (uri) {
      Image.getSize(
        uri,
        (w, h) => alive && setRatio(h / w),
        () => alive && setRatio(1.414),
      );
    }
    return () => {
      alive = false;
    };
  }, [uri]);

  return (
    <View style={styles.panel}>
      {visible ? (
        uri ? (
          <ScrollView style={{ height: HAUTEUR }} nestedScrollEnabled>
            <Pressable onPress={() => setViewerOpen(true)} accessibilityRole="imagebutton" accessibilityLabel="Agrandir la facture">
              <Image source={{ uri }} style={{ width, height: width * (ratio ?? 1.414) }} resizeMode="contain" />
            </Pressable>
          </ScrollView>
        ) : (
          <View style={[styles.noPreview, { height: HAUTEUR }]}>
            <MaterialCommunityIcons name="file-pdf-box" size={40} color={colors.danger} />
            <Text style={styles.noPreviewText}>Aperçu impossible pour ce document.</Text>
          </View>
        )
      ) : null}
      <View style={styles.toolbar}>
        {visible && scan.apercus.length > 1
          ? scan.apercus.map((pageUri, index) => (
              <Chip key={pageUri} label={`Page ${index + 1}`} selected={index === page} onPress={() => setPage(index)} />
            ))
          : null}
        {visible && uri ? <Chip icon="magnify-plus-outline" label="Agrandir" onPress={() => setViewerOpen(true)} /> : null}
        <Chip
          icon={visible ? 'eye-off-outline' : 'eye-outline'}
          label={visible ? 'Masquer la facture' : 'Afficher la facture'}
          onPress={() => setVisible(!visible)}
        />
      </View>
      <DocumentViewer
        visible={viewerOpen}
        pages={scan.apercus}
        initialPage={page}
        onClose={() => setViewerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, padding: spacing.sm },
  noPreview: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  noPreviewText: { fontSize: fontSize.label, color: colors.textMuted },
});
