import { MaterialCommunityIcons } from '@expo/vector-icons';
import { forwardRef, useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View, type TextInput } from 'react-native';

import { colors, fonts, formSize, radii, spacing } from '../theme';
import { estConnu, rechercher } from '../utils/suggestions';
import { useReveler } from './FormScroll';
import { TextField, type TextFieldProps } from './TextField';

interface Props extends Omit<TextFieldProps, 'onFocus' | 'onBlur' | 'returnKeyType' | 'onSubmitEditing' | 'multiline'> {
  /** The names already used, the most recent or most used first. */
  options: string[];
  /** Offered before he types; default: the first options. */
  recents?: string[];
  /** A suggestion tapped; by default it is written in the field (onChangeText). */
  onPick?: (nom: string) => void;
  /** Offers a last row « Créer « … » » when what is typed is not one of the options. */
  creatable?: boolean;
  /** What « Créer » does; by default it keeps the name typed and moves on. */
  onCreate?: (nom: string) => void;
  createLabel?: (nom: string) => string;
  /** Moves on to the next field: after a pick, and on the keyboard's "next" key. */
  onNext?: () => void;
  max?: number;
}

/**
 * A text field that suggests, right under it, the names already used that
 * match what he types (start of the name first, accents and case ignored,
 * the matched part in bold); the most recent ones as soon as it is focused.
 * One tap writes the name and moves on. Must sit in a FormScroll, whose
 * taps pass through while the keyboard is up.
 *
 * shortcut: no inline "ghost" completion (grey rest of the best name in the
 * input): its text cannot be aligned with the input's on Android without
 * trying it on the phone; the list does the same job.
 */
export const AutoCompleteField = forwardRef<TextInput, Props>(function AutoCompleteField(
  { options, recents, onPick, creatable, onCreate, createLabel = (nom) => `Créer « ${nom} »`, onNext, max = 5, value, onChangeText, ...champ },
  ref,
) {
  const [ouvert, setOuvert] = useState(false);
  const bloc = useRef<View>(null);
  const reveler = useReveler();
  const proposes = ouvert ? rechercher(value.trim() ? options : (recents ?? options), value, max) : [];
  const nouveau = value.trim();
  const creer = ouvert && (creatable || onCreate !== undefined) && nouveau !== '' && !estConnu(options, nouveau);
  const visible = proposes.length > 0 || creer;

  useEffect(() => {
    if (visible) {
      reveler(bloc.current);
    }
  }, [visible, value, reveler]);

  const suivant = () => (onNext ? onNext() : Keyboard.dismiss());
  const choisir = (nom: string) => {
    setOuvert(false);
    (onPick ?? onChangeText)(nom);
    suivant();
  };

  return (
    <View ref={bloc} collapsable={false} style={styles.bloc}>
      <TextField
        ref={ref}
        {...champ}
        value={value}
        onChangeText={(texte) => {
          setOuvert(true);
          onChangeText(texte);
        }}
        onFocus={() => setOuvert(true)}
        onBlur={() => {
          setOuvert(false);
          reveler(null);
        }}
        returnKeyType={onNext ? 'next' : 'done'}
        onSubmitEditing={onNext}
      />
      {visible ? (
        <View style={styles.liste}>
          {proposes.map((s, i) => (
            <Pressable
              key={s.nom}
              onPress={() => choisir(s.nom)}
              accessibilityRole="button"
              accessibilityLabel={s.nom}
              style={({ pressed }) => [styles.ligne, i > 0 && styles.separee, pressed && styles.appuyee]}
            >
              <Text style={styles.texte} numberOfLines={1}>
                {s.nom.slice(0, s.debut)}
                <Text style={styles.gras}>{s.nom.slice(s.debut, s.fin)}</Text>
                {s.nom.slice(s.fin)}
              </Text>
              <MaterialCommunityIcons name="arrow-top-left" size={18} color={colors.textMuted} />
            </Pressable>
          ))}
          {creer ? (
            <Pressable
              onPress={() => {
                setOuvert(false);
                if (onCreate) {
                  onCreate(nouveau);
                } else {
                  choisir(nouveau);
                }
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.ligne, proposes.length > 0 && styles.separee, pressed && styles.appuyee]}
            >
              <MaterialCommunityIcons name="plus" size={18} color={colors.text} />
              <Text style={[styles.texte, styles.gras]} numberOfLines={1}>
                {createLabel(nouveau)}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  bloc: { gap: spacing.xs },
  liste: {
    borderWidth: 1.5,
    borderColor: colors.text,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  ligne: {
    minHeight: formSize.suggestion,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md - 4,
  },
  separee: { borderTopWidth: 1, borderTopColor: colors.border },
  appuyee: { backgroundColor: colors.surfacePressed },
  texte: { flex: 1, fontFamily: fonts.regular, fontSize: formSize.input, lineHeight: 22, color: colors.text },
  gras: { fontFamily: fonts.bold },
});
