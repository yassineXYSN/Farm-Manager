import { createContext, forwardRef, useCallback, useContext, useImperativeHandle, useRef, type ReactNode, type RefObject } from 'react';
import { ScrollView, StyleSheet, type View } from 'react-native';

import { formSize, spacing } from '../theme';

type Reveler = (vue: View | null) => void;

const RevelerContext = createContext<Reveler>(() => undefined);

/** Brings a block (a field and the suggestions under it) into view; null = the field let go. */
export const useReveler = () => useContext(RevelerContext);

const MARGE = spacing.sm;

/**
 * A form's scrolling body, between the header and the footer. Taps on a
 * suggestion go through while the keyboard is up, and a field can ask to be
 * shown whole with the list it opens under it: Android only scrolls the
 * input itself into view, so the list would open below the keyboard.
 */
export const FormScroll = forwardRef<ScrollView, { children: ReactNode }>(function FormScroll({ children }, ref) {
  const scroll = useRef<ScrollView>(null);
  const contenu = useRef<View>(null);
  const hauteur = useRef(0);
  const decalage = useRef(0);
  // Shown again when the keyboard opens and the form shrinks.
  const enCours = useRef<View | null>(null);
  useImperativeHandle(ref, () => scroll.current as ScrollView);

  const reveler = useCallback<Reveler>((vue) => {
    enCours.current = vue;
    const cible = contenu.current;
    if (!vue || !cible) {
      return;
    }
    try {
      vue.measureLayout(cible, (_x, y, _largeur, h) => {
        const visible = hauteur.current;
        const haut = decalage.current;
        if (visible <= 0 || (y >= haut && y + h + MARGE <= haut + visible)) {
          return;
        }
        // Taller than the screen: its top (the field being typed) stays in sight.
        scroll.current?.scrollTo({ y: Math.max(0, Math.min(y - MARGE, y + h + MARGE - visible)), animated: true });
      });
    } catch {
      // Not measured (not laid out yet): the field is in view anyway.
    }
  }, []);

  return (
    <RevelerContext.Provider value={reveler}>
      <ScrollView
        ref={scroll}
        innerViewRef={contenu as RefObject<View>}
        contentContainerStyle={styles.contenu}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={(e) => {
          decalage.current = e.nativeEvent.contentOffset.y;
        }}
        onLayout={(e) => {
          hauteur.current = e.nativeEvent.layout.height;
          if (enCours.current) {
            reveler(enCours.current);
          }
        }}
      >
        {children}
      </ScrollView>
    </RevelerContext.Provider>
  );
});

const styles = StyleSheet.create({
  contenu: { padding: spacing.md, paddingTop: spacing.md - 4, gap: formSize.gap, paddingBottom: spacing.lg },
});
