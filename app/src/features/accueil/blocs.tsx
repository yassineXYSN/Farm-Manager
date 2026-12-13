import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, LayoutAnimation, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { BigButton } from '../../components/BigButton';
import { PressableScale } from '../../components/PressableScale';
import type { AccueilCaisses, Activite } from '../../db/accueil';
import type { CaisseResume } from '../../db/caisses';
import { plural } from '../../db/validate';
import { bandFor, colors, fonts, radii, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { daysBetween, formatDateFr, formatMois } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import type { Tache } from './taches';

// The Accueil's blocks, drawn like a seed-sack label: white paper, ink, the
// figures in heavy condensed type, each caisse in its own band. Every text is
// 14 sp or more and grows with the phone's font size; every target is 48 dp
// or more. Motion: the press, and the "À faire" list opening; nothing moves
// when the phone asks for reduced motion.

type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

function useReduceMotion() {
  const [reduit, setReduit] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then(setReduit).catch(() => undefined);
    const abonnement = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduit);
    return () => abonnement?.remove();
  }, []);
  return reduit;
}

/** An amount as TalkBack should say it: "moins 1 500,250 dinars". */
export const parle = (millimes: number) => `${millimes < 0 ? 'moins ' : ''}${formatDinars(Math.abs(millimes), { unit: false })} dinars`;

/** 'Aujourd'hui', 'Hier', else the date. */
function jour(date: string, today: string): string {
  const ecart = daysBetween(date, today);
  return ecart === 0 ? "Aujourd'hui" : ecart === 1 ? 'Hier' : formatDateFr(date);
}

/** '2026-10' → "d'octobre", '2026-09' → 'de septembre'. */
function deMois(mois: string): string {
  const nom = formatMois(mois).split(' ')[0].toLowerCase();
  return /^[aeiouéh]/.test(nom) ? `d'${nom}` : `de ${nom}`;
}

const TONS = {
  danger: { fond: colors.dangerSoft, encre: colors.danger },
  warning: { fond: colors.warningSoft, encre: colors.warning },
};

/** A short status with an icon, so its color is never alone (14 sp: ui.tsx's Tag is 13). */
function Etiquette({ label, ton }: { label: string; ton: keyof typeof TONS }) {
  const t = TONS[ton];
  return (
    <View style={[styles.etiquette, { backgroundColor: t.fond }]}>
      <MaterialCommunityIcons name="alert-circle" size={16} color={t.encre} />
      <Text style={[styles.etiquetteTexte, { color: t.encre }]}>{label}</Text>
    </View>
  );
}

/** A section heading, with an optional link on the right. */
export function EnTete({ titre, lien }: { titre: string; lien?: { label: string; a11y: string; onPress: () => void } }) {
  return (
    <View style={styles.enTete}>
      <Text style={type.section} accessibilityRole="header">
        {titre}
      </Text>
      {lien ? (
        <PressableScale onPress={lien.onPress} accessibilityRole="button" accessibilityLabel={lien.a11y} style={styles.lien} hitSlop={4}>
          <Text style={styles.lienTexte}>{lien.label}</Text>
          <MaterialCommunityIcons name="chevron-right" size={20} color={colors.text} />
        </PressableScale>
      ) : null}
    </View>
  );
}

/** Where a block's figures go while they are read: the same footprint, so nothing jumps. */
export function Squelette({ hauteur }: { hauteur: number }) {
  return (
    <View style={[styles.squelette, { height: hauteur }]} accessible accessibilityLabel="Chargement">
      <View style={[styles.squeletteTrait, { width: '35%' }]} />
      <View style={[styles.squeletteTrait, styles.squeletteGros, { width: '70%' }]} />
      <View style={[styles.squeletteTrait, { width: '50%' }]} />
    </View>
  );
}

/** A block that could not be read: says so where it would be, and offers to read it again. */
export function BlocErreur({ titre, erreur, onRetry }: { titre: string; erreur: unknown; onRetry: () => void }) {
  return (
    <View style={styles.erreur}>
      <View style={styles.erreurLigne}>
        <MaterialCommunityIcons name="alert-circle" size={20} color={colors.danger} />
        <Text style={styles.erreurTitre} accessibilityRole="alert">
          {titre} : lecture impossible
        </Text>
      </View>
      <Text style={type.muted}>{errorMessage(erreur)}</Text>
      <PressableScale onPress={onRetry} accessibilityRole="button" style={styles.reessayer}>
        <MaterialCommunityIcons name="refresh" size={20} color={colors.text} />
        <Text style={styles.reessayerTexte}>Réessayer</Text>
      </PressableScale>
    </View>
  );
}

// --- Total caisses ---

function enDeux(millimes: number): [string, string] {
  const texte = formatDinars(millimes);
  const virgule = texte.lastIndexOf(',');
  return [texte.slice(0, virgule), texte.slice(virgule)];
}

const rattachees = (n: number) => `${plural(n, 'caisse')} rattachée${n > 1 ? 's' : ''}`;

/** The figure he opens the app for: what is left in the caisses, and what went out this month. */
export function Tresor({ data, onStats }: { data: AccueilCaisses; onStats: () => void }) {
  const [dinars, reste] = enDeux(data.totalMillimes);
  const negatif = data.totalMillimes < 0;
  const depenses = data.depensesMoisMillimes;
  return (
    <View style={styles.tresor}>
      <View
        style={styles.tresorHaut}
        accessible
        accessibilityLabel={`Total caisses : ${parle(data.totalMillimes)}. Entrées moins dépenses, toutes caisses.`}
      >
        <View style={styles.tresorTag}>
          <Text style={styles.tresorTagTexte}>Total caisses</Text>
        </View>
        <Text style={[styles.tresorChiffre, negatif && { color: colors.danger }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
          {dinars}
          <Text style={styles.tresorDecimales}>{reste}</Text>
        </Text>
        <Text style={type.muted}>Entrées moins dépenses, toutes caisses</Text>
      </View>
      {data.totauxGlobales.length > 0 ? (
        <View style={styles.tresorGlobales}>
          {data.totauxGlobales.map((globale) => (
            <View
              key={globale.id}
              style={styles.tresorGlobale}
              accessible
              accessibilityLabel={`Total ${globale.nom} : ${parle(globale.totalMillimes)}, avec ${rattachees(globale.nbCaisses)}.`}
            >
              <View style={styles.flex}>
                <Text style={type.bodyStrong} numberOfLines={1}>
                  {globale.nom}
                </Text>
                <Text style={type.muted}>
                  {globale.nbCaisses === 0 ? 'Aucune caisse rattachée' : `Avec ${rattachees(globale.nbCaisses)}`}
                </Text>
              </View>
              <Amount millimes={globale.totalMillimes} kind="solde" style={styles.moisMontant} />
            </View>
          ))}
        </View>
      ) : null}
      <PressableScale
        onPress={onStats}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={`Dépenses ${deMois(data.mois)} : ${parle(depenses)}. ${formatMois(data.moisPrecedent).split(' ')[0]} : ${parle(data.depensesMoisPrecedentMillimes)}.`}
        accessibilityHint="Ouvre les statistiques"
        style={({ pressed }) => [styles.tresorMois, pressed && styles.presse]}
      >
        <View style={styles.flex}>
          <Text style={type.bodyStrong}>Dépenses {deMois(data.mois)}</Text>
          <Text style={type.muted}>
            {formatMois(data.moisPrecedent).split(' ')[0]} : {formatDinars(data.depensesMoisPrecedentMillimes)}
          </Text>
        </View>
        {depenses > 0 ? (
          <Amount millimes={depenses} kind="depense" style={styles.moisMontant} />
        ) : (
          <Text style={[type.amount, styles.moisMontant]}>{formatDinars(0)}</Text>
        )}
        <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
      </PressableScale>
    </View>
  );
}

// --- À faire ---

/** Up to this many tasks show whole; past it, the two most urgent and a line to see the others. */
const VISIBLES = 3;

/** What is late, due soon or wrong; shown only when there is something. */
export function AFaire({ taches, onOuvrir }: { taches: Tache[]; onOuvrir: (tache: Tache) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const reduit = useReduceMotion();
  const tour = useRef(new Animated.Value(0)).current;
  const montrees = taches.length <= VISIBLES ? taches.length : VISIBLES - 1;
  const caches = taches.length - montrees;

  const basculer = () => {
    if (!reduit) {
      LayoutAnimation.configureNext(LayoutAnimation.create(180, LayoutAnimation.Types.easeOut, LayoutAnimation.Properties.opacity));
      Animated.timing(tour, { toValue: ouvert ? 0 : 1, duration: 180, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }).start();
    } else {
      tour.setValue(ouvert ? 0 : 1);
    }
    setOuvert(!ouvert);
  };

  const urgent = taches.some((t) => t.ton === 'danger');
  return (
    <View style={styles.panneau}>
      <View style={styles.enTete}>
        <View style={styles.aFaireTitre}>
          <MaterialCommunityIcons name="alert-circle" size={22} color={urgent ? colors.danger : colors.warning} />
          <Text style={type.section} accessibilityRole="header">
            À faire
          </Text>
        </View>
        <View style={styles.compte} accessible accessibilityLabel={plural(taches.length, 'chose')}>
          <Text style={styles.compteTexte}>{taches.length}</Text>
        </View>
      </View>
      {(ouvert ? taches : taches.slice(0, montrees)).map((tache) => (
        <LigneTache key={tache.cle} tache={tache} onPress={() => onOuvrir(tache)} />
      ))}
      {caches > 0 ? (
        <PressableScale
          onPress={basculer}
          accessibilityRole="button"
          accessibilityState={{ expanded: ouvert }}
          style={({ pressed }) => [styles.voirPlus, pressed && styles.presse]}
        >
          <Text style={styles.lienTexte}>{ouvert ? 'Voir moins' : `Voir ${plural(caches, 'autre')}`}</Text>
          <Animated.View style={{ transform: [{ rotate: tour.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
            <MaterialCommunityIcons name="chevron-down" size={22} color={colors.text} />
          </Animated.View>
        </PressableScale>
      ) : null}
    </View>
  );
}

function LigneTache({ tache, onPress }: { tache: Tache; onPress: () => void }) {
  const t = TONS[tache.ton];
  return (
    <PressableScale
      onPress={onPress}
      scale={0.98}
      accessibilityRole="button"
      accessibilityLabel={`${tache.titre}, ${tache.detail}${tache.valeur ? `, ${tache.valeur.texte.replace('DT', 'dinars')}` : ''}`}
      style={({ pressed }) => [styles.ligne, pressed && styles.presse]}
    >
      <View style={[styles.pastille, { backgroundColor: t.fond }]}>
        <MaterialCommunityIcons name={tache.icone} size={22} color={t.encre} />
      </View>
      <View style={styles.flex}>
        <View style={styles.haut}>
          <Text style={[type.bodyStrong, styles.titreLigne]}>{tache.titre}</Text>
          {tache.valeur ? <Text style={[styles.valeur, { color: tache.valeur.couleur }]}>{tache.valeur.texte}</Text> : null}
        </View>
        <Text style={[styles.detailTon, { color: t.encre }]}>{tache.detail}</Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textMuted} />
    </PressableScale>
  );
}

// --- Quick actions ---

export type CleAction = 'caisse' | 'vente' | 'achat' | 'stock' | 'pointage' | 'paiement' | 'credit';

const ACTIONS: { cle: CleAction; label: string; a11y: string; icone: Icone }[] = [
  { cle: 'vente', label: '+ Vente', a11y: 'Nouvelle vente', icone: 'basket-plus-outline' },
  { cle: 'achat', label: '+ Achat', a11y: 'Nouvel achat, à crédit', icone: 'truck-plus-outline' },
  { cle: 'stock', label: '+ Stock', a11y: 'Mouvement de stock', icone: 'package-variant-plus' },
  { cle: 'pointage', label: 'Pointage', a11y: 'Pointage du jour', icone: 'clipboard-check-outline' },
  { cle: 'paiement', label: 'Paiement', a11y: "Paiement d'un crédit, reçu ou versé", icone: 'hand-coin-outline' },
  { cle: 'credit', label: '+ Crédit', a11y: 'Nouveau crédit', icone: 'handshake-outline' },
];

/** The daily jobs, one tap each, as on his home-screen widgets: "+ Caisse" first. */
export function Actions({ onAction }: { onAction: (cle: CleAction) => void }) {
  return (
    <View style={styles.actions}>
      <PressableScale
        onPress={() => onAction('caisse')}
        accessibilityRole="button"
        accessibilityLabel="Ajouter à une caisse : dépense ou entrée"
        style={({ pressed }) => [styles.principale, pressed && { backgroundColor: colors.accentPressed }]}
      >
        <View style={styles.principaleIcone}>
          <MaterialCommunityIcons name="cash-register" size={28} color={colors.accent} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.principaleLabel}>+ Caisse</Text>
          <Text style={styles.principaleSous}>Dépense ou entrée</Text>
        </View>
      </PressableScale>
      <View style={styles.grille}>
        {ACTIONS.map((action) => (
          <PressableScale
            key={action.cle}
            onPress={() => onAction(action.cle)}
            accessibilityRole="button"
            accessibilityLabel={action.a11y}
            style={({ pressed }) => [styles.tuile, pressed && styles.presse]}
          >
            <MaterialCommunityIcons name={action.icone} size={26} color={colors.text} />
            <Text style={styles.tuileLabel}>{action.label}</Text>
          </PressableScale>
        ))}
      </View>
    </View>
  );
}

// --- Caisses ---

const BANDES = 5;

/**
 * Each caisse in its band. Money only enters through a global caisse: it
 * shows its solde; the caisses under it only spend, so they show what they have
 * spent, never a solde "in the red". A caisse under none shows its solde, as on
 * the Caisses tab.
 */
export function Bandes({
  data,
  onCaisse,
  onTout,
  onBilan,
}: {
  data: AccueilCaisses;
  onCaisse: (id: number) => void;
  onTout: () => void;
  /** A global caisse's analysis (one row per global caisse). */
  onBilan: (globaleId: number) => void;
}) {
  const triees = [...data.caisses].sort((a, b) => Number(b.globale) - Number(a.globale));
  const enPlus = triees.length - BANDES;
  return (
    <View style={styles.panneau}>
      <EnTete
        titre="Caisses"
        lien={{ label: enPlus > 0 ? `Les ${triees.length}` : 'Tout voir', a11y: 'Ouvrir les caisses', onPress: onTout }}
      />
      <View style={styles.bandes}>
        {triees.slice(0, BANDES).map((caisse) => (
          <Bande
            key={caisse.id}
            caisse={caisse}
            depense={caisse.groupeId !== null}
            onPress={() => onCaisse(caisse.id)}
          />
        ))}
      </View>
      {data.globales.map((globale) => (
        <PressableScale
          key={globale.id}
          onPress={() => onBilan(globale.id)}
          scale={0.98}
          accessibilityRole="button"
          style={({ pressed }) => [styles.ligne, pressed && styles.presse]}
        >
          <View style={[styles.pastille, { backgroundColor: colors.sunken }]}>
            <MaterialCommunityIcons name="scale-balance" size={22} color={colors.text} />
          </View>
          <Text style={[type.bodyStrong, styles.flex]}>{data.globales.length > 1 ? `Bilan : ${globale.nom}` : 'Bilan de la caisse globale'}</Text>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
        </PressableScale>
      ))}
    </View>
  );
}

function Bande({ caisse, depense, onPress }: { caisse: CaisseResume; depense: boolean; onPress: () => void }) {
  const band = bandFor(caisse.id);
  const millimes = depense ? caisse.totalDepensesMillimes : caisse.soldeMillimes;
  return (
    <PressableScale
      onPress={onPress}
      scale={0.98}
      accessibilityRole="button"
      accessibilityLabel={`${caisse.nom}, ${depense ? 'dépensé' : 'solde'} ${parle(millimes)}`}
      style={[styles.bande, { backgroundColor: band.fill }]}
    >
      <Text style={[styles.bandeNom, { color: band.on }]} numberOfLines={2}>
        {caisse.nom}
      </Text>
      <View style={styles.bandeTag}>
        <Text style={styles.bandeTagLabel}>{depense ? 'Dépensé' : 'Solde'}</Text>
        {depense ? (
          <Text style={styles.bandeMontant}>{formatDinars(millimes)}</Text>
        ) : (
          <Amount millimes={millimes} kind="solde" style={styles.bandeMontant} />
        )}
      </View>
    </PressableScale>
  );
}

// --- The rest of the farm, one figure each ---

export interface Rangee {
  cle: string;
  titre: string;
  /** The row's one figure, drawn; null when there is none to show. */
  chiffre: ReactNode;
  /** Spoken in place of the figure. */
  chiffreParle: string;
  detail: string;
  etiquette?: { label: string; ton: 'danger' | 'warning' };
  a11y: string;
  onPress: () => void;
}

/** One white label, one line per module: the figure he wants from it, and a tap to open it. */
export function Registre({ rangees }: { rangees: Rangee[] }) {
  return (
    <View style={[styles.panneau, styles.registre]}>
      {rangees.map((rangee, index) => (
        <LigneRegistre key={rangee.cle} rangee={rangee} premiere={index === 0} />
      ))}
    </View>
  );
}

function LigneRegistre({ rangee, premiere }: { rangee: Rangee; premiere: boolean }) {
  return (
    <PressableScale
      onPress={rangee.onPress}
      scale={0.98}
      accessibilityRole="button"
      accessibilityLabel={[rangee.titre, rangee.chiffreParle, rangee.detail, rangee.etiquette?.label].filter(Boolean).join(', ')}
      accessibilityHint={rangee.a11y}
      style={({ pressed }) => [styles.rangee, !premiere && styles.rangeeTrait, pressed && styles.presse]}
    >
      <View style={styles.flex}>
        <View style={styles.haut}>
          <Text style={[styles.rangeeTitre, styles.titreLigne]}>{rangee.titre}</Text>
          {rangee.chiffre}
        </View>
        <Text style={type.muted}>{rangee.detail}</Text>
        {rangee.etiquette ? <Etiquette label={rangee.etiquette.label} ton={rangee.etiquette.ton} /> : null}
      </View>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
    </PressableScale>
  );
}

export const chiffreStyle = StyleSheet.create({
  chiffre: { fontFamily: fonts.condensedHeavy, fontSize: 24, lineHeight: 28, fontVariant: ['tabular-nums'], color: colors.text, marginLeft: 'auto' },
});

// --- Dernières opérations ---

function decrire(a: Activite): { icone: Icone; titre: string; sous: string; montant: ReactNode; parle: string } {
  switch (a.sorte) {
    case 'operation': {
      const entree = a.montantMillimes > 0;
      const abs = Math.abs(a.montantMillimes);
      return {
        icone: entree ? 'cash-plus' : 'cash-minus',
        titre: a.designation || (entree ? 'Entrée' : 'Dépense'),
        sous: a.caisseNom,
        montant: <Amount millimes={abs} kind={entree ? 'entree' : 'depense'} style={styles.activiteMontant} />,
        parle: `${entree ? 'entrée' : 'dépense'} ${parle(abs)}`,
      };
    }
    case 'vente':
      return {
        icone: 'basket-outline',
        titre: `Vente ${a.siteNom}`,
        sous: [a.clientNom, a.creditMillimes > 0 ? 'à crédit' : 'comptant'].filter(Boolean).join(' · '),
        montant: <Amount millimes={a.montantMillimes} kind="vente" style={styles.activiteMontant} />,
        parle: parle(a.montantMillimes),
      };
    case 'achat':
      return {
        icone: 'truck-delivery-outline',
        titre: a.produit,
        sous: ['Achat à crédit', a.fournisseurNom].filter(Boolean).join(' · '),
        montant: <Text style={[type.amount, styles.activiteMontant]}>{formatDinars(a.montantMillimes)}</Text>,
        parle: parle(a.montantMillimes),
      };
    case 'paiement': {
      const recu = a.type === 'client';
      return {
        icone: 'hand-coin-outline',
        titre: recu ? `Reçu de ${a.nom}` : `Payé à ${a.nom}`,
        sous: 'Paiement de crédit',
        montant: <Amount millimes={a.montantMillimes} kind={recu ? 'entree' : 'depense'} style={styles.activiteMontant} />,
        parle: `${recu ? 'reçu' : 'payé'} ${parle(a.montantMillimes)}`,
      };
    }
  }
}

export function Activites({ lignes, today, onOuvrir }: { lignes: Activite[]; today: string; onOuvrir: (a: Activite) => void }) {
  return (
    <View style={styles.panneau}>
      <EnTete titre="Dernières opérations" />
      {lignes.length === 0 ? (
        <Text style={type.muted}>Rien d'enregistré pour l'instant.</Text>
      ) : (
        lignes.map((a) => {
          const d = decrire(a);
          return (
            <PressableScale
              key={`${a.sorte}-${a.id}`}
              onPress={() => onOuvrir(a)}
              scale={0.98}
              accessibilityRole="button"
              accessibilityLabel={`${jour(a.date, today)}, ${d.titre}, ${d.sous}, ${d.parle}`}
              style={({ pressed }) => [styles.ligne, pressed && styles.presse]}
            >
              <View style={[styles.pastille, { backgroundColor: colors.sunken }]}>
                <MaterialCommunityIcons name={d.icone} size={22} color={colors.text} />
              </View>
              <View style={styles.flex}>
                <View style={styles.haut}>
                  <Text style={[type.bodyStrong, styles.titreLigne]} numberOfLines={1}>
                    {d.titre}
                  </Text>
                  {d.montant}
                </View>
                <Text style={type.muted} numberOfLines={1}>
                  {jour(a.date, today)} · {d.sous}
                </Text>
              </View>
            </PressableScale>
          );
        })
      )}
    </View>
  );
}

// --- First run ---

/** A new install: what to create first, or how to bring his accounts in. */
export function PremiersPas({
  onCreer,
  onImporter,
  onRestaurer,
}: {
  onCreer: () => void;
  onImporter: () => void;
  onRestaurer: () => void;
}) {
  return (
    <View style={[styles.panneau, styles.bienvenue]}>
      <View style={styles.bienvenueTag}>
        <MaterialCommunityIcons name="sprout-outline" size={34} color={colors.text} />
      </View>
      <Text style={type.heading} accessibilityRole="header">
        Bienvenue
      </Text>
      <Text style={type.body}>Vos comptes restent sur ce téléphone : pas de compte, pas d'internet. Pour commencer :</Text>
      <Etape n="1" titre="La caisse globale" detail="Là où l'argent entre. Cochez « Caisse globale » en la créant." />
      <Etape n="2" titre="Une caisse par activité" detail="Céréales, élevage… chacune compte ce qu'elle dépense." />
      <BigButton icon="plus" label="Créer une caisse" onPress={onCreer} />
      <Text style={[type.bodyStrong, styles.dejaComptes]}>Vous avez déjà vos comptes ?</Text>
      <BigButton variant="secondary" icon="file-excel-outline" label="Importer depuis Excel" onPress={onImporter} />
      <BigButton variant="secondary" icon="backup-restore" label="Restaurer une sauvegarde" onPress={onRestaurer} />
    </View>
  );
}

function Etape({ n, titre, detail }: { n: string; titre: string; detail: string }) {
  return (
    <View style={styles.etape}>
      <View style={styles.etapeNumero}>
        <Text style={styles.etapeNumeroTexte}>{n}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={type.bodyStrong}>{titre}</Text>
        <Text style={type.muted}>{detail}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  presse: { backgroundColor: colors.surfacePressed },
  panneau: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  enTete: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 32 },
  lien: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: spacing.sm, marginVertical: -8 },
  lienTexte: { ...type.label, fontFamily: fonts.semibold },
  etiquette: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.sm,
    marginTop: 4,
  },
  etiquetteTexte: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18 },
  squelette: { borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: spacing.md },
  squeletteTrait: { height: 14, borderRadius: radii.sm, backgroundColor: colors.sunken },
  squeletteGros: { height: 36 },
  erreur: { borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.danger, padding: spacing.md, gap: spacing.sm },
  erreurLigne: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  erreurTitre: { ...type.bodyStrong, color: colors.danger, flex: 1 },
  reessayer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: colors.text,
  },
  reessayerTexte: { ...type.button, color: colors.text },
  // Total caisses: a sack's printed label, boxed in ink.
  tresor: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 2, borderColor: colors.text, overflow: 'hidden' },
  tresorHaut: { padding: spacing.md, paddingBottom: spacing.md - 2, gap: 4 },
  tresorGlobales: { borderTopWidth: 1, borderTopColor: colors.border },
  tresorGlobale: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  tresorTag: { alignSelf: 'flex-start', backgroundColor: colors.text, borderRadius: radii.sm, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  tresorTagTexte: { fontFamily: fonts.condensedHeavy, fontSize: 16, lineHeight: 22, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.accent },
  tresorChiffre: { ...type.display, fontVariant: ['tabular-nums'], marginTop: 4 },
  tresorDecimales: { fontFamily: fonts.condensedBold, fontSize: 24 },
  tresorMois: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    backgroundColor: colors.sunken,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  moisMontant: { fontFamily: fonts.condensedHeavy, fontSize: 24, lineHeight: 28 },
  // À faire
  aFaireTitre: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  compte: { minWidth: 30, height: 30, borderRadius: radii.pill, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  compteTexte: { fontFamily: fonts.condensedHeavy, fontSize: 17, lineHeight: 22, color: colors.onPrimary },
  ligne: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    minHeight: 60,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    marginHorizontal: -spacing.sm,
    borderRadius: radii.md,
  },
  pastille: { width: 42, height: 42, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  detailTon: { ...type.label, fontFamily: fonts.semibold },
  /** A row's title and its amount on one line; the amount drops under the title when both do not fit. */
  haut: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: spacing.sm },
  titreLigne: { flexShrink: 1 },
  valeur: { fontFamily: fonts.condensedBold, fontSize: 20, lineHeight: 24, fontVariant: ['tabular-nums'], marginLeft: 'auto' },
  voirPlus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 48, borderRadius: radii.md },
  // Quick actions
  actions: { gap: spacing.sm },
  principale: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 76,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderRadius: radii.lg,
    backgroundColor: colors.accent,
  },
  principaleIcone: { width: 52, height: 52, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.text },
  principaleLabel: { fontFamily: fonts.condensedHeavy, fontSize: 28, lineHeight: 32, color: colors.onAccent },
  principaleSous: { ...type.label, color: colors.onAccent },
  grille: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tuile: {
    flexGrow: 1,
    flexBasis: '30%',
    minHeight: 80,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 10,
    borderRadius: radii.md + 2,
    borderWidth: 1.5,
    borderColor: colors.text,
    backgroundColor: colors.surface,
  },
  tuileLabel: { ...type.bodyStrong, fontSize: 16, lineHeight: 20, textAlign: 'center' },
  // Caisses
  bandes: { gap: 6 },
  bande: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 60,
    paddingLeft: spacing.md,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: radii.md,
  },
  bandeNom: { flex: 1, fontFamily: fonts.condensedBold, fontSize: 20, lineHeight: 24, letterSpacing: 0.6, textTransform: 'uppercase' },
  bandeTag: { backgroundColor: colors.surface, borderRadius: radii.sm + 2, paddingHorizontal: 10, paddingVertical: 4, alignItems: 'flex-end', maxWidth: '62%' },
  bandeTagLabel: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 18, color: colors.textMuted },
  bandeMontant: { fontFamily: fonts.condensedBold, fontSize: 21, lineHeight: 25, fontVariant: ['tabular-nums'], color: colors.text },
  // Registre
  registre: { paddingVertical: 4, gap: 0 },
  rangee: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 64, paddingVertical: 12, marginHorizontal: -spacing.sm, paddingHorizontal: spacing.sm, borderRadius: radii.md },
  rangeeTrait: { borderTopWidth: 1, borderTopColor: colors.border, borderRadius: 0 },
  rangeeTitre: { fontFamily: fonts.condensedBold, fontSize: 19, lineHeight: 24, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.text },
  // Activité
  activiteMontant: { fontSize: 19, lineHeight: 24, marginLeft: 'auto' },
  // First run
  bienvenue: { borderWidth: 2, borderColor: colors.text, padding: spacing.lg - 4, gap: spacing.md },
  bienvenueTag: {
    width: 64,
    height: 64,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    transform: [{ rotate: '-4deg' }],
  },
  etape: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  etapeNumero: { width: 32, height: 32, borderRadius: radii.pill, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  etapeNumeroTexte: { fontFamily: fonts.condensedHeavy, fontSize: 18, lineHeight: 22, color: colors.accent },
  dejaComptes: { marginTop: spacing.sm },
});
