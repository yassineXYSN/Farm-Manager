import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, formSize, radii, spacing } from '../theme';
import { BigButton } from './BigButton';
import { ErrorText } from './ErrorText';
import { field } from './fieldStyles';
import { ScreenFooter } from './ScreenFooter';

// The pieces every add form shares, the normal ones and the widgets' quick
// ones: one-tap choices, the footer with its two save buttons, the "saved"
// banner. Compact (formSize): a whole form fits the screen.

/** A label over something that is not a text field (choices, a list). */
export function FieldGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={field.group}>
      <Text style={field.label}>{label}</Text>
      {children}
    </View>
  );
}

export interface OptionChoix<K extends string | number> {
  cle: K;
  libelle: string;
  icone?: keyof typeof MaterialCommunityIcons.glyphMap;
  /** Fill when chosen; ink by default. */
  couleur?: string;
}

/** One button per choice, one tap to pick; the chosen one filled and ticked. Wraps when there are many. */
export function Choix<K extends string | number>({
  label,
  options,
  valeur,
  onChoix,
}: {
  label?: string;
  options: OptionChoix<K>[];
  valeur: K | null;
  onChoix: (cle: K) => void;
}) {
  const boutons = (
    <View style={styles.choix} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const choisi = option.cle === valeur;
        const couleur = option.couleur ?? colors.primary;
        const fg = choisi ? colors.onPrimary : colors.text;
        return (
          <Pressable
            key={String(option.cle)}
            onPress={() => onChoix(option.cle)}
            accessibilityRole="radio"
            accessibilityState={{ selected: choisi }}
            style={({ pressed }) => [
              styles.bouton,
              { borderColor: choisi ? couleur : colors.outline },
              choisi && { backgroundColor: couleur },
              pressed && !choisi && styles.appuye,
            ]}
          >
            {choisi ? (
              <MaterialCommunityIcons name="check" size={18} color={fg} />
            ) : option.icone ? (
              <MaterialCommunityIcons name={option.icone} size={18} color={fg} />
            ) : null}
            <Text style={[styles.boutonTexte, choisi && styles.boutonTexteChoisi]} numberOfLines={1}>
              {option.libelle}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
  return label ? <FieldGroup label={label}>{boutons}</FieldGroup> : boutons;
}

/**
 * The form's footer, always in sight above the keyboard: "Enregistrer", and
 * for a new entry "Enregistrer et en ajouter une autre" beside it.
 */
export function PiedFormulaire({
  onEnregistrer,
  label = 'Enregistrer',
  icon = 'check-bold',
  onAutre,
  autreLabel = 'Enregistrer et en ajouter une autre',
  occupe,
  erreur,
}: {
  onEnregistrer: () => void;
  /** The main button, "Enregistrer" by default. */
  label?: string;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  /** A new entry only. */
  onAutre?: () => void;
  autreLabel?: string;
  occupe: boolean;
  erreur?: string;
}) {
  return (
    <ScreenFooter>
      {erreur ? <ErrorText message={erreur} /> : null}
      <View style={styles.boutons}>
        {onAutre ? (
          <View style={styles.bouton1}>
            <BigButton compact icon="plus" variant="secondary" label={autreLabel} onPress={onAutre} disabled={occupe} />
          </View>
        ) : null}
        {/* Beside the long secondary label, the main button takes only its own width. */}
        <View style={onAutre ? styles.principal : styles.bouton1}>
          <BigButton compact icon={icon} label={label} onPress={onEnregistrer} busy={occupe} />
        </View>
      </View>
    </ScreenFooter>
  );
}

/** "Dépense enregistrée…" after "en ajouter une autre". */
export function Enregistre({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <View style={styles.enregistre} accessibilityLiveRegion="polite">
      <MaterialCommunityIcons name="check-circle" size={20} color={colors.success} />
      <Text style={styles.enregistreTexte}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  choix: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  bouton: {
    minHeight: formSize.field - 2,
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md - 6,
    borderWidth: 1.5,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  appuye: { backgroundColor: colors.surfacePressed },
  boutonTexte: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.text, flexShrink: 1 },
  boutonTexteChoisi: { color: colors.onPrimary, fontFamily: fonts.bold },
  boutons: { flexDirection: 'row', gap: spacing.sm },
  bouton1: { flex: 1 },
  principal: { flexShrink: 0, minWidth: 136 },
  enregistre: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md - 4,
    borderRadius: radii.md,
    backgroundColor: colors.successSoft,
  },
  enregistreTexte: { flex: 1, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.success },
});
