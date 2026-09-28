import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fontSize, spacing } from '../theme';
import { BigButton } from './BigButton';
import { Chip } from './Chip';
import { ZoomableImage } from './ZoomableImage';

interface Props {
  visible: boolean;
  /** The pages as images; empty while `loading`. */
  pages: string[];
  onClose: () => void;
  loading?: boolean;
  error?: string;
  initialPage?: number;
}

/** A receipt, a photo or a PDF's pages full screen, to read closely: pinch to zoom, one page at a time. */
export function DocumentViewer({ visible, pages, onClose, loading, error, initialPage = 0 }: Props) {
  const [page, setPage] = useState(initialPage);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (visible) {
      setPage(initialPage);
    }
  }, [visible, initialPage]);

  const uri = pages[Math.min(page, pages.length - 1)];

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.viewer, { paddingTop: insets.top }]}>
        {pages.length > 1 ? (
          <View style={styles.pages}>
            {pages.map((pageUri, index) => (
              <Chip key={pageUri} label={`Page ${index + 1}`} selected={index === page} onPress={() => setPage(index)} />
            ))}
          </View>
        ) : null}
        <View style={styles.image}>
          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.onPrimary} size="large" />
              <Text style={styles.message}>Préparation du document…</Text>
            </View>
          ) : error ? (
            <Text style={styles.message}>{error}</Text>
          ) : uri ? (
            <ZoomableImage key={uri} uri={uri} />
          ) : null}
        </View>
        {/* Edge to edge: keep "Fermer" clear of the system navigation bar. */}
        <View style={[styles.footer, { paddingBottom: spacing.xl + insets.bottom }]}>
          {uri && !loading ? (
            <Text style={styles.hint}>Écartez deux doigts pour agrandir, touchez deux fois pour zoomer.</Text>
          ) : null}
          <BigButton label="Fermer" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  viewer: { flex: 1, backgroundColor: '#000000' },
  pages: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, padding: spacing.md },
  image: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  message: { color: colors.onPrimary, fontSize: fontSize.body, padding: spacing.lg, textAlign: 'center' },
  footer: { padding: spacing.md, gap: spacing.sm },
  hint: { color: '#CCCCCC', fontSize: fontSize.label, textAlign: 'center' },
});
