import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressableScale } from '../components/PressableScale';
import type { OngletBarre } from '../db/parametres';
import { useOngletsBarre } from '../features/settings/barreQueries';
import { colors, fonts, radii } from '../theme';

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;
type Nom = OngletBarre | 'Accueil';

export const LIBELLES_BARRE: Record<Nom, string> = {
  Accueil: 'Accueil',
  Caisses: 'Caisses',
  StockTab: 'Stock',
  Ventes: 'Ventes',
  Approvisionnement: 'Achats',
  Credits: 'Crédits',
};

/** Outline when idle, filled when active. */
const ICONES: Record<Nom, [IconName, IconName]> = {
  Accueil: ['home-outline', 'home'],
  Caisses: ['wallet-outline', 'wallet'],
  StockTab: ['warehouse', 'warehouse'],
  Ventes: ['basket-outline', 'basket'],
  Approvisionnement: ['truck-delivery-outline', 'truck-delivery'],
  Credits: ['handshake-outline', 'handshake'],
};

const PILL_W = 64;
const PILL_H = 32;
const easeOut = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * The bar: four destinations he chose (Paramètres → Barre du bas) around
 * Accueil, always in the middle. One yellow pill slides under the active
 * icon on a spring the next tap can interrupt, the icon lifts a little and
 * the label turns heavy. Transform and opacity only, on the native thread;
 * with reduced motion the pill jumps and nothing moves.
 */
export function BottomBar({ state, navigation }: BottomTabBarProps) {
  const { bottom } = useSafeAreaInsets();
  const choisis = useOngletsBarre();
  const noms: Nom[] = [choisis[0], choisis[1], 'Accueil', choisis[2], choisis[3]];
  const [largeur, setLargeur] = useState(0);
  const reduit = useReduceMotion();

  const actif = noms.findIndex((nom) => state.routes[state.index]?.name === nom);
  const slot = largeur / noms.length;
  const x = useRef(new Animated.Value(0)).current;
  const visible = useRef(new Animated.Value(0)).current;
  const place = useRef(false);

  useEffect(() => {
    if (!largeur) {
      return;
    }
    const cible = Math.max(actif, 0) * slot + (slot - PILL_W) / 2;
    if (!place.current || reduit) {
      // First layout, or reduced motion: no travel.
      x.setValue(cible);
      visible.setValue(actif >= 0 ? 1 : 0);
      place.current = true;
      return;
    }
    Animated.spring(x, { toValue: cible, useNativeDriver: true, damping: 18, stiffness: 240, mass: 0.8 }).start();
    Animated.timing(visible, { toValue: actif >= 0 ? 1 : 0, duration: 160, easing: easeOut, useNativeDriver: true }).start();
  }, [actif, largeur, slot, reduit, x, visible]);

  return (
    <View style={[styles.bar, { height: 72 + bottom, paddingBottom: bottom }]} onLayout={(e) => setLargeur(e.nativeEvent.layout.width)}>
      {largeur > 0 ? <Animated.View pointerEvents="none" style={[styles.pill, { opacity: visible, transform: [{ translateX: x }] }]} /> : null}
      {noms.map((nom, index) => {
        const route = state.routes.find((r) => r.name === nom);
        if (!route) {
          return <View key={nom} style={styles.item} />;
        }
        const focus = index === actif;
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focus && !event.defaultPrevented) {
            navigation.navigate(route.name, route.params);
          }
        };
        return <Destination key={nom} nom={nom} focus={focus} reduit={reduit} onPress={onPress} />;
      })}
    </View>
  );
}

function Destination({ nom, focus, reduit, onPress }: { nom: Nom; focus: boolean; reduit: boolean; onPress: () => void }) {
  const lift = useRef(new Animated.Value(focus ? 1 : 0)).current;
  useEffect(() => {
    if (reduit) {
      lift.setValue(focus ? 1 : 0);
    } else {
      Animated.spring(lift, { toValue: focus ? 1 : 0, useNativeDriver: true, damping: 14, stiffness: 260, mass: 0.7 }).start();
    }
  }, [focus, reduit, lift]);

  const [contour, plein] = ICONES[nom];
  const monte = lift.interpolate({ inputRange: [0, 1], outputRange: [0, -1] });
  const grossit = lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
  return (
    <PressableScale
      onPress={onPress}
      style={styles.item}
      accessibilityRole="tab"
      accessibilityLabel={LIBELLES_BARRE[nom]}
      accessibilityState={{ selected: focus }}
      scale={0.92}
    >
      <Animated.View style={[styles.icone, { transform: [{ translateY: monte }, { scale: grossit }] }]}>
        <MaterialCommunityIcons name={focus ? plein : contour} size={24} color={focus ? colors.text : colors.textMuted} />
      </Animated.View>
      <Animated.Text style={[styles.label, focus && styles.labelActif]} numberOfLines={1}>
        {LIBELLES_BARRE[nom]}
      </Animated.Text>
    </PressableScale>
  );
}

function useReduceMotion() {
  const [reduit, setReduit] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then(setReduit).catch(() => undefined);
    const abonnement = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduit);
    return () => abonnement?.remove();
  }, []);
  return reduit;
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: 8,
  },
  // Behind the icons, at the height of the icon row.
  pill: { position: 'absolute', top: 8, left: 0, width: PILL_W, height: PILL_H, borderRadius: radii.pill, backgroundColor: colors.accent },
  item: { flex: 1, alignItems: 'center', gap: 4 },
  icone: { width: PILL_W, height: PILL_H, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.textMuted, marginTop: 2 },
  labelActif: { color: colors.text, fontFamily: fonts.condensedHeavy, fontSize: 14 },
});
