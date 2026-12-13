import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { confirmDestructive } from '../../components/confirm';
import { ErrorText } from '../../components/ErrorText';
import type { SauvegardeVerifiee } from '../../db/backup';
import { colors, fonts, fontSize, minTouchSize, radii, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { decrireFichier, formatTaille } from './fichiers';
import { dateExport, LIBELLES_TABLES, resumeDonnees } from './libelles';
import { useCompteTelephone, useEnvoyerSauvegarde, useRestaurer, useSauvegardesLocales, useVerifierFichier } from './queries';
import { choisirFichier } from './stockage';
import { carte } from './styles';

type Etape =
  | { type: 'choix' }
  | { type: 'apercu'; verifiee: SauvegardeVerifiee; source: string }
  | { type: 'terminee'; compte: Record<string, number>; copie: string };

const PLATEFORMES: Record<string, string> = { android: 'Android', ios: 'iPhone' };

/** Width of the preview's two number columns. */
const NOMBRE = 76;

/**
 * Paramètres → Restaurer une sauvegarde: pick a file (or a backup kept on the
 * phone), see it checked and compared with the phone's data, then replace —
 * after the red button and a dialog, with a copy of the phone's data kept.
 */
export function RestaurationScreen() {
  const navigation = useNavigation();
  const [etape, setEtape] = useState<Etape>({ type: 'choix' });
  const [erreurChoix, setErreurChoix] = useState<string>();
  const verifier = useVerifierFichier();
  const restaurer = useRestaurer();

  const verifierFichier = (uri: string, nom: string) => {
    setErreurChoix(undefined);
    verifier.mutate(
      { uri, nom },
      { onSuccess: (verifiee) => setEtape({ type: 'apercu', verifiee, source: decrireFichier(nom)?.libelle ?? nom }) },
    );
  };

  const choisir = async () => {
    try {
      const fichier = await choisirFichier();
      if (fichier) {
        verifierFichier(fichier.uri, fichier.nom);
      }
    } catch (error) {
      setErreurChoix(errorMessage(error));
    }
  };

  const occupe = verifier.isPending || restaurer.isPending;

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {etape.type !== 'terminee' ? (
        <View style={carte.warning}>
          <Text style={carte.danger}>Restaurer remplace toutes les données de ce téléphone par celles de la sauvegarde.</Text>
          <Text style={carte.muted}>
            Avant de remplacer, l'application garde une copie des données actuelles sur le téléphone.
          </Text>
        </View>
      ) : null}

      {etape.type === 'choix' ? (
        <>
          <BigButton icon="folder-open-outline" label="Choisir un fichier…" onPress={choisir} disabled={occupe} />
          {verifier.isPending ? <Text style={carte.text}>Vérification de la sauvegarde…</Text> : null}
          {erreurChoix ?? verifier.error ? <ErrorText message={erreurChoix ?? errorMessage(verifier.error)} /> : null}
          <SauvegardesLocales onRestaurer={verifierFichier} disabled={occupe} />
        </>
      ) : null}

      {etape.type === 'apercu' ? (
        <Apercu
          verifiee={etape.verifiee}
          source={etape.source}
          enCours={restaurer.isPending}
          erreur={restaurer.error ? `La restauration a échoué : ${errorMessage(restaurer.error)} Rien n'a été modifié.` : undefined}
          onAutre={() => {
            restaurer.reset();
            verifier.reset();
            setEtape({ type: 'choix' });
          }}
          onRemplacer={() =>
            restaurer.mutate(etape.verifiee, {
              onSuccess: ({ copie }) => setEtape({ type: 'terminee', compte: etape.verifiee.compte, copie }),
            })
          }
        />
      ) : null}

      {etape.type === 'terminee' ? (
        <View style={carte.card}>
          <Text style={carte.title}>Sauvegarde restaurée</Text>
          <Text style={carte.text}>{resumeDonnees(etape.compte) ?? 'La sauvegarde ne contenait aucune donnée saisie.'}</Text>
          <Text style={carte.muted}>
            Une copie des données d'avant est gardée sur le téléphone : {decrireFichier(etape.copie)?.libelle ?? etape.copie}.
          </Text>
          <BigButton
            icon="home-outline"
            label="Retour à l'accueil"
            onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Onglets', params: { screen: 'Accueil' } }] })}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

function SauvegardesLocales({ onRestaurer, disabled }: { onRestaurer: (uri: string, nom: string) => void; disabled: boolean }) {
  const locales = useSauvegardesLocales();
  const envoyer = useEnvoyerSauvegarde();
  const fichiers = locales.data ?? [];
  return (
    <View style={carte.card}>
      <Text style={carte.title}>Sauvegardes sur ce téléphone</Text>
      {locales.isSuccess && fichiers.length === 0 ? <Text style={carte.muted}>Aucune sauvegarde sur ce téléphone.</Text> : null}
      {locales.error ? <ErrorText message={errorMessage(locales.error)} /> : null}
      {fichiers.map((fichier) => (
        <View key={fichier.nom} style={styles.fichier}>
          <View style={styles.fichierTexte}>
            <Text style={carte.strong}>{fichier.libelle}</Text>
            {fichier.taille !== null ? <Text style={carte.muted}>{formatTaille(fichier.taille)}</Text> : null}
          </View>
          <View style={styles.actions}>
            <Action icon="backup-restore" label="Restaurer" onPress={() => onRestaurer(fichier.uri, fichier.nom)} disabled={disabled} />
            <Action
              icon="share-variant-outline"
              label="Envoyer"
              onPress={() => envoyer.mutate({ uri: fichier.uri, nom: fichier.nom })}
              disabled={disabled || envoyer.isPending}
            />
          </View>
        </View>
      ))}
      {envoyer.error ? <ErrorText message={errorMessage(envoyer.error)} /> : null}
      <Text style={carte.muted}>
        Une copie gardée sur le téléphone disparaît avec lui : envoyez vos sauvegardes ailleurs.
      </Text>
    </View>
  );
}

interface ApercuProps {
  verifiee: SauvegardeVerifiee;
  source: string;
  enCours: boolean;
  erreur?: string;
  onAutre: () => void;
  onRemplacer: () => void;
}

function Apercu({ verifiee, source, enCours, erreur, onAutre, onRemplacer }: ApercuProps) {
  const telephone = useCompteTelephone();
  const quand = dateExport(verifiee.infos.exporteLe);
  const origine = [PLATEFORMES[verifiee.infos.plateforme], verifiee.infos.versionApplication && `version ${verifiee.infos.versionApplication}`]
    .filter(Boolean)
    .join(' · ');

  const remplacer = async () => {
    const actuelles = telephone.data ? resumeDonnees(telephone.data) : null;
    const ok = await confirmDestructive({
      title: 'Remplacer toutes les données ?',
      message:
        `${actuelles ? `Les données actuelles de ce téléphone (${actuelles}) seront remplacées` : 'Ce téléphone recevra les données'} ` +
        `par celles de la sauvegarde${quand ? ` du ${quand}` : ''}. ` +
        'Une copie des données actuelles est gardée sur le téléphone.',
      confirmLabel: 'Remplacer',
    });
    if (ok) {
      onRemplacer();
    }
  };

  return (
    <View style={carte.card}>
      <Text style={carte.title}>Aperçu</Text>
      <Text style={carte.text}>{quand ? `Sauvegarde du ${quand}` : source}</Text>
      {origine ? <Text style={carte.muted}>{origine}</Text> : null}
      <Text style={carte.ok}>Sauvegarde vérifiée : elle est complète et lisible.</Text>
      <View style={styles.table} accessibilityLabel="Comparaison de la sauvegarde et du téléphone">
        <View style={styles.ligne}>
          <Text style={[styles.cellule, styles.libelle]} />
          <Text style={[styles.cellule, styles.entete]}>Sauvegarde</Text>
          <Text style={[styles.cellule, styles.entete]}>Téléphone</Text>
        </View>
        {LIBELLES_TABLES.map(([table, libelle]) => (
          <View
            key={table}
            style={styles.ligne}
            accessible
            accessibilityLabel={`${libelle} : ${verifiee.compte[table] ?? 0} dans la sauvegarde, ${telephone.data ? (telephone.data[table] ?? 0) : '…'} sur ce téléphone`}
          >
            <Text style={[styles.cellule, styles.libelle]}>{libelle}</Text>
            <Text style={[styles.cellule, styles.nombre]}>{verifiee.compte[table] ?? 0}</Text>
            <Text style={[styles.cellule, styles.nombre]}>{telephone.data ? (telephone.data[table] ?? 0) : '…'}</Text>
          </View>
        ))}
      </View>
      <BigButton
        icon="alert-outline"
        variant="danger"
        label={enCours ? 'Restauration en cours…' : 'Remplacer mes données par cette sauvegarde'}
        onPress={remplacer}
        disabled={enCours || !telephone.data}
      />
      {erreur ? <ErrorText message={erreur} /> : null}
      <BigButton label="Choisir une autre sauvegarde" variant="secondary" onPress={onAutre} disabled={enCours} />
    </View>
  );
}

function Action({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.action, pressed && styles.actionPressed, disabled && styles.disabled]}
    >
      <MaterialCommunityIcons name={icon} size={22} color={colors.primary} />
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.md },
  fichier: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm },
  fichierTexte: { gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: {
    minHeight: minTouchSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  actionPressed: { backgroundColor: colors.surfacePressed },
  disabled: { opacity: 0.5 },
  actionLabel: { fontFamily: fonts.semibold, fontSize: fontSize.body, color: colors.primary },
  table: { borderTopWidth: 1, borderTopColor: colors.border },
  ligne: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: spacing.xs },
  cellule: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.text },
  // Fixed number columns: the label gets the rest, "Approvisionnements" included.
  libelle: { flex: 1, flexShrink: 1 },
  entete: { fontFamily: fonts.bold, width: NOMBRE, fontSize: 13, textAlign: 'right' },
  nombre: { width: NOMBRE, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
