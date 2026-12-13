import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '../theme';

/**
 * While a screen reads its data: grey bars where the content will land,
 * rather than a spinner in the middle of nothing. Reads are local and fast,
 * so this mostly shows for a blink.
 */
export function Loading() {
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View style={styles.container} accessibilityLabel="Chargement…" accessibilityRole="progressbar">
      <Animated.View style={{ opacity: pulse, gap: spacing.md }}>
        <View style={[styles.block, styles.tall]} />
        <View style={styles.block} />
        <View style={styles.block} />
        <View style={[styles.block, styles.short]} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing.md, backgroundColor: colors.background },
  block: { height: 64, borderRadius: radii.md, backgroundColor: colors.border },
  tall: { height: 120 },
  short: { width: '60%' },
});
