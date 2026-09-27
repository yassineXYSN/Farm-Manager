import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fontSize, radius, spacing } from '../theme';
import { pickPhoto } from '../utils/photos';
import { BigButton } from './BigButton';
import { Chip } from './Chip';

interface Props {
  label: string;
  /** The photo on the form: a saved one, a freshly picked cache URI, or null. */
  value: string | null;
  onChange: (uri: string | null) => void;
}

/**
 * An optional photo (a receipt, a bon de livraison): take it or pick it,
 * see it full screen, remove it. The file itself is only copied when the
 * form is saved (see saveWithPhoto).
 */
export function PhotoField({ label, value, onChange }: Props) {
  const [viewerOpen, setViewerOpen] = useState(false);
  const bottomInset = useSafeAreaInsets().bottom;

  const take = async (source: 'camera' | 'galerie') => {
    const uri = await pickPhoto(source);
    if (uri) {
      onChange(uri);
    }
  };

  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      {value ? (
        <View style={styles.photoRow}>
          <Pressable onPress={() => setViewerOpen(true)} accessibilityRole="imagebutton" accessibilityLabel="Voir la photo en grand">
            <Image source={{ uri: value }} style={styles.thumbnail} />
          </Pressable>
          <Chip icon="close" label="Retirer la photo" onPress={() => onChange(null)} />
        </View>
      ) : null}
      <View style={styles.chips}>
        <Chip icon="camera-outline" label={value ? 'Reprendre' : 'Appareil photo'} onPress={() => take('camera')} />
        <Chip icon="image-outline" label="Galerie" onPress={() => take('galerie')} />
      </View>

      <Modal visible={viewerOpen} animationType="fade" onRequestClose={() => setViewerOpen(false)} statusBarTranslucent>
        <View style={styles.viewer}>
          {value ? <Image source={{ uri: value }} style={styles.viewerImage} resizeMode="contain" /> : null}
          {/* Edge to edge: keep "Fermer" clear of the system navigation bar. */}
          <View style={[styles.viewerFooter, { paddingBottom: spacing.xl + bottomInset }]}>
            <BigButton label="Fermer" variant="secondary" onPress={() => setViewerOpen(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  label: { fontSize: fontSize.label, fontWeight: '600', color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumbnail: { width: 120, height: 160, borderRadius: radius, backgroundColor: colors.border },
  viewer: { flex: 1, backgroundColor: '#000000' },
  viewerImage: { flex: 1 },
  viewerFooter: { padding: spacing.md },
});
