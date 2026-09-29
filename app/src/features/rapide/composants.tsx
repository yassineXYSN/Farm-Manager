import { MaterialCommunityIcons } from '@expo/vector-icons';
import { forwardRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { DatePickerDialog } from '../../components/DatePickerDialog';
import { ErrorText } from '../../components/ErrorText';
import { ScreenFooter } from '../../components/ScreenFooter';
import { colors, radius, spacing } from '../../theme';
import { formatDateFr, todayIso, yesterdayIso } from '../../utils/dates';

// The quick-add screens' pieces: bigger than the app's forms, so they can be
// used with one thumb, standing in a field, with gloves on.

export const TAILLE = { texte: 19, titre: 16, montant: 44 };

export function Section({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.titre}>{titre}</Text>
      {children}
    </View>
  );
}

export interface OptionRapide<K extends string | number> {
  cle: K;
  libelle: string;
  icone?: keyof typeof MaterialCommunityIcons.glyphMap;
  couleur?: string;
}

/** Big buttons, one per choice; the chosen one filled. */
export function GrosChoix<K extends string | number>({
  options,
  valeur,
  onChoix,
}: {
  options: OptionRapide<K>[];
  valeur: K | null;
  onChoix: (cle: K) => void;
}) {
  return (
    <View style={styles.choix}>
      {options.map((option) => {
        const choisi = option.cle === valeur;
        const couleur = option.couleur ?? colors.primary;
        return (
          <Pressable
            key={String(option.cle)}
            onPress={() => onChoix(option.cle)}
            accessibilityRole="radio"
            accessibilityState={{ selected: choisi }}
            style={({ pressed }) => [
              styles.bouton,
              { borderColor: choisi ? couleur : colors.border },
              choisi && { backgroundColor: couleur },
              pressed && !choisi && styles.appuye,
            ]}
          >
            {option.icone ? (
              <MaterialCommunityIcons name={option.icone} size={24} color={choisi ? colors.onPrimary : colors.text} />
            ) : null}
            <Text style={[styles.boutonTexte, choisi && styles.boutonTexteChoisi]} numberOfLines={1}>
              {option.libelle}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The amount, large enough to read at arm's length; opens the number keypad. */
export const MontantGeant = forwardRef<
  TextInput,
  { libelle: string; valeur: string; onChange: (valeur: string) => void; erreur?: string; autoFocus?: boolean }
>(function MontantGeant({ libelle, valeur, onChange, erreur, autoFocus }, ref) {
  return (
    <Section titre={libelle}>
      <View style={[styles.montant, erreur ? styles.montantErreur : null]}>
        <TextInput
          ref={ref}
          accessibilityLabel={libelle}
          style={styles.montantTexte}
          value={valeur}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={colors.border}
          autoFocus={autoFocus}
          selectTextOnFocus
        />
        <Text style={styles.devise}>DT</Text>
      </View>
      {erreur ? <ErrorText message={erreur} /> : null}
    </Section>
  );
});

/** A text field in the quick-add size. */
export function ChampRapide({
  libelle,
  valeur,
  onChange,
  erreur,
  placeholder,
  majuscules = 'sentences',
  clavier,
}: {
  libelle: string;
  valeur: string;
  onChange: (valeur: string) => void;
  erreur?: string;
  placeholder?: string;
  majuscules?: 'none' | 'sentences' | 'words';
  clavier?: 'default' | 'decimal-pad';
}) {
  return (
    <View style={styles.champ}>
      <TextInput
        accessibilityLabel={libelle}
        style={[styles.champTexte, erreur ? styles.montantErreur : null]}
        value={valeur}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        autoCapitalize={majuscules}
        keyboardType={clavier}
      />
      {erreur ? <ErrorText message={erreur} /> : null}
    </View>
  );
}

/** Suggestions to tap instead of typing: what he types most. */
export function Suggestions({ items, onChoix }: { items: string[]; onChoix: (item: string) => void }) {
  if (items.length === 0) {
    return null;
  }
  return (
    <View style={styles.suggestions}>
      {items.map((item) => (
        <Pressable
          key={item}
          onPress={() => onChoix(item)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.suggestion, pressed && styles.appuye]}
        >
          <Text style={styles.suggestionTexte} numberOfLines={1}>
            {item}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Aujourd'hui (the usual), hier, or another day from the calendar. */
export function DateRapide({ valeur, onChange }: { valeur: string; onChange: (date: string) => void }) {
  const [calendrier, setCalendrier] = useState(false);
  const aujourdhui = todayIso();
  const hier = yesterdayIso();
  const autre = valeur !== aujourdhui && valeur !== hier;
  return (
    <Section titre="Date">
      <GrosChoix
        options={[
          { cle: 'aujourdhui', libelle: "Aujourd'hui" },
          { cle: 'hier', libelle: 'Hier' },
          { cle: 'autre', libelle: autre ? formatDateFr(valeur) : 'Autre date…', icone: 'calendar' },
        ]}
        valeur={valeur === aujourdhui ? 'aujourdhui' : valeur === hier ? 'hier' : 'autre'}
        onChoix={(cle) => (cle === 'aujourdhui' ? onChange(aujourdhui) : cle === 'hier' ? onChange(hier) : setCalendrier(true))}
      />
      <DatePickerDialog
        visible={calendrier}
        value={valeur}
        maximumDate={aujourdhui}
        onPick={onChange}
        onClose={() => setCalendrier(false)}
      />
    </Section>
  );
}

/** Save, always in sight above the keyboard. */
export function PiedRapide({
  onEnregistrer,
  onAutre,
  occupe,
  erreur,
}: {
  onEnregistrer: () => void;
  onAutre: () => void;
  occupe: boolean;
  erreur?: string;
}) {
  return (
    <ScreenFooter>
      {erreur ? <ErrorText message={erreur} /> : null}
      <BigButton icon="check-bold" label={occupe ? 'Enregistrement…' : 'Enregistrer'} onPress={onEnregistrer} disabled={occupe} />
      <BigButton icon="plus" variant="secondary" label="Enregistrer et en ajouter une autre" onPress={onAutre} disabled={occupe} />
    </ScreenFooter>
  );
}

/** "Dépense enregistrée" after "en ajouter une autre". */
export function Enregistre({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <View style={styles.enregistre} accessibilityLiveRegion="polite">
      <MaterialCommunityIcons name="check-circle" size={24} color={colors.success} />
      <Text style={styles.enregistreTexte}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  titre: { fontSize: TAILLE.titre, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
  choix: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  bouton: {
    minHeight: 56,
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderWidth: 2,
    borderRadius: radius,
    backgroundColor: colors.surface,
  },
  appuye: { backgroundColor: colors.surfacePressed },
  boutonTexte: { fontSize: TAILLE.texte, fontWeight: '600', color: colors.text },
  boutonTexteChoisi: { color: colors.onPrimary, fontWeight: '700' },
  montant: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: radius,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
  },
  montantErreur: { borderColor: colors.danger },
  montantTexte: {
    flex: 1,
    fontSize: TAILLE.montant,
    fontWeight: '700',
    color: colors.text,
    paddingVertical: spacing.sm,
    fontVariant: ['tabular-nums'],
  },
  devise: { fontSize: 24, fontWeight: '700', color: colors.textMuted },
  champ: { gap: spacing.xs },
  champTexte: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    fontSize: TAILLE.texte,
    color: colors.text,
  },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  suggestion: {
    minHeight: 48,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  suggestionTexte: { fontSize: 17, color: colors.text },
  enregistre: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius,
    backgroundColor: colors.selected,
  },
  enregistreTexte: { flex: 1, fontSize: 17, fontWeight: '600', color: colors.success },
});
