import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { ErrorText } from '../../components/ErrorText';
import { TimeField } from '../../components/TimeField';
import { MAX_JOURS_AVANT, type RappelSettings } from '../../db/parametres';
import { colors, fonts, fontSize, minTouchSize, radii, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { useRappelSettings, useSaveRappelSettings } from '../credits/queries';
import { joursAvantLabel } from '../credits/rappels';
import { useAskNotificationPermission, useNotificationPermission } from '../credits/useRappelsSync';

/** When credit reminders arrive, and whether the phone lets them show. */
export function RappelsCard() {
  const settings = useRappelSettings();
  const save = useSaveRappelSettings();

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Rappels de crédits</Text>
      <Text style={styles.muted}>Un rappel arrive sur le téléphone avant la date d'échéance de chaque crédit.</Text>
      {settings.data ? (
        <Reglages
          settings={settings.data}
          onChange={(changes) => save.mutate({ ...(settings.data as RappelSettings), ...changes })}
        />
      ) : null}
      {settings.error ?? save.error ? <ErrorText message={errorMessage(settings.error ?? save.error)} /> : null}
      <Permission />
    </View>
  );
}

function Reglages({ settings, onChange }: { settings: RappelSettings; onChange: (changes: Partial<RappelSettings>) => void }) {
  const { joursAvant, heure, minute } = settings;
  return (
    <>
      <View style={styles.field}>
        <Text style={styles.label}>Quand</Text>
        <View style={styles.stepper}>
          <StepButton
            icon="minus"
            label="Un jour de moins"
            disabled={joursAvant === 0}
            onPress={() => onChange({ joursAvant: joursAvant - 1 })}
          />
          <Text style={styles.stepValue} accessibilityLiveRegion="polite">
            {joursAvantLabel(joursAvant)}
          </Text>
          <StepButton
            icon="plus"
            label="Un jour de plus"
            disabled={joursAvant === MAX_JOURS_AVANT}
            onPress={() => onChange({ joursAvant: joursAvant + 1 })}
          />
        </View>
      </View>
      <TimeField label="Heure du rappel" heure={heure} minute={minute} onChange={(h, m) => onChange({ heure: h, minute: m })} />
    </>
  );
}

function StepButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'minus' | 'plus';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.step, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <MaterialCommunityIcons name={icon} size={28} color={colors.primary} />
    </Pressable>
  );
}

function Permission() {
  const permission = useNotificationPermission();
  const ask = useAskNotificationPermission();
  if (!permission.data) {
    return null;
  }
  const { status, canAskAgain } = permission.data;
  if (status === 'granted') {
    return (
      <View style={styles.status}>
        <MaterialCommunityIcons name="bell-check-outline" size={22} color={colors.success} />
        <Text style={styles.ok}>Notifications autorisées.</Text>
      </View>
    );
  }
  // Once Android stops asking, only the phone's settings can allow them.
  const blocked = status === 'denied' && !canAskAgain;
  return (
    <>
      <View style={styles.status}>
        <MaterialCommunityIcons name="bell-off-outline" size={22} color={colors.danger} />
        <Text style={styles.blocked}>
          {blocked
            ? "Les notifications sont bloquées : aucun rappel ne s'affichera."
            : 'Les notifications ne sont pas encore autorisées.'}
        </Text>
      </View>
      <BigButton
        variant="secondary"
        icon={blocked ? 'cog-outline' : 'bell-ring-outline'}
        label={blocked ? 'Ouvrir les réglages du téléphone' : 'Autoriser les notifications'}
        onPress={() => (blocked ? void Linking.openSettings() : void ask())}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  cardTitle: { fontFamily: fonts.condensedBold, fontSize: fontSize.title, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21 },
  field: { gap: spacing.xs },
  label: { fontFamily: fonts.semibold, fontSize: fontSize.label, color: colors.text },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  step: {
    width: minTouchSize,
    height: minTouchSize,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.surfacePressed },
  disabled: { opacity: 0.4 },
  stepValue: { fontFamily: fonts.bold, flex: 1, textAlign: 'center', fontSize: fontSize.body, color: colors.text },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ok: { fontFamily: fonts.semibold, flex: 1, fontSize: fontSize.body, color: colors.success },
  blocked: { fontFamily: fonts.regular, flex: 1, fontSize: fontSize.body, color: colors.danger },
});
