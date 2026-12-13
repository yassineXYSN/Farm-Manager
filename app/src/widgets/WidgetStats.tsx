import { FlexWidget, TextWidget, type TextWidgetProps } from 'react-native-android-widget';

import type { ChiffresFerme } from '../db/widgetStats';
import { formatDinars } from '../utils/currency';
import { ECART, ECART_LIGNES, miseEnPage, PAD_H, PAD_V } from './mesuresStats';

// « Firemti · Chiffres »: four figures on the home screen, on an ink card like
// the « + Vente » widget, in the app's heavy condensed figures. White figures
// and yellow labels (both over 11:1 on the ink); the late credits in a light
// red, which on the ink reads better than the app's own danger red. A tap
// opens the Accueil. Plain functions of their props: a widget has no state.

export const LIEN_STATS = 'gestionferme://accueil';

const ENCRE = '#15140F';
const JAUNE = '#FFC629';
const BLANC = '#FFFFFF';
const ROUGE = '#FF7A6B';
const GRIS = '#B8B4A8';

const MONTANT = 'BarlowCondensed_800ExtraBold';
const TEXTE = 'Barlow_600SemiBold';

/**
 * The sizes are worked out for the card (mesuresStats.ts), so the phone's font
 * scale must not grow the text past it: figures this heavy are readable as they are.
 */
const Texte = (props: TextWidgetProps) => <TextWidget allowFontScaling={false} maxLines={1} {...props} />;

/** What TalkBack says for an amount: « moins 1 500,250 dinars ». */
const dit = (millimes: number) => `${millimes < 0 ? 'moins ' : ''}${formatDinars(Math.abs(millimes), { unit: false })} dinars`;

const enRetard = (nb: number) => (nb > 0 ? `, dont ${nb} en retard` : '');

export function accessibilite(c: ChiffresFerme, heure: string): string {
  return (
    `Firemti, vos chiffres. Total caisses : ${dit(c.totalCaissesMillimes)}. ` +
    `On nous doit : ${dit(c.creancesMillimes)}${enRetard(c.nbCreancesEnRetard)}. ` +
    `Nous devons : ${dit(c.dettesMillimes)}${enRetard(c.nbDettesEnRetard)}. ` +
    `Dépenses du mois : ${dit(c.depensesMoisMillimes)}. Mis à jour à ${heure}. Touchez pour ouvrir l'accueil.`
  );
}

interface TuileProps {
  libelle: string;
  texte: string;
  largeur: number;
  taille: number;
  taillePetit: number;
  retard: number;
}

function Tuile({ libelle, texte, largeur, taille, taillePetit, retard }: TuileProps) {
  return (
    <FlexWidget style={{ width: largeur, flexDirection: 'column', alignItems: 'flex-start' }}>
      <Texte text={libelle} style={{ fontSize: taillePetit, fontFamily: TEXTE, color: JAUNE }} />
      <Texte text={texte} style={{ fontSize: taille, fontFamily: MONTANT, color: BLANC }} />
      {retard > 0 ? (
        <Texte text={`dont ${retard} en retard`} style={{ fontSize: taillePetit, fontFamily: TEXTE, color: ROUGE }} />
      ) : null}
    </FlexWidget>
  );
}

const carte = {
  height: 'match_parent',
  width: 'match_parent',
  backgroundColor: ENCRE,
  borderRadius: 22,
  flexDirection: 'column',
  justifyContent: 'center',
  alignItems: 'flex-start',
  paddingHorizontal: PAD_H,
  paddingVertical: PAD_V,
} as const;

/** The widget when the figures cannot be read (database missing, not migrated, locked…). */
function WidgetOuvrir() {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: LIEN_STATS }}
      accessibilityLabel="Firemti : ouvrez l'application pour afficher vos chiffres"
      style={{ ...carte, alignItems: 'center', flexGap: 4 }}
    >
      <Texte text="FIREMTI" style={{ fontSize: 20, fontFamily: MONTANT, color: JAUNE }} />
      <Texte
        text="Ouvrez Firemti pour afficher vos chiffres"
        maxLines={2}
        style={{ fontSize: 13, fontFamily: TEXTE, color: BLANC, textAlign: 'center' }}
      />
    </FlexWidget>
  );
}

interface Props {
  /** null = unreadable: the calm « Ouvrez Firemti » card. */
  chiffres: ChiffresFerme | null;
  /** « 14:32 ». */
  heure: string;
  /** Size of the widget on the home screen, in dp (0 = unknown). */
  largeur: number;
  hauteur: number;
}

export function WidgetStats({ chiffres, heure, largeur, hauteur }: Props) {
  if (!chiffres) {
    return <WidgetOuvrir />;
  }
  const { totalCaissesMillimes, creancesMillimes, dettesMillimes, depensesMoisMillimes, nbCreancesEnRetard, nbDettesEnRetard } = chiffres;
  const mesures = miseEnPage(
    [totalCaissesMillimes, creancesMillimes, dettesMillimes, depensesMoisMillimes],
    largeur,
    hauteur,
    (nbCreancesEnRetard > 0 ? 1 : 0) + (nbDettesEnRetard > 0 ? 1 : 0),
  );
  const tuile = (libelle: string, i: number, retard = 0) => (
    <Tuile
      libelle={libelle}
      texte={mesures.textes[i]}
      largeur={mesures.largeurTuile}
      taille={mesures.taille}
      taillePetit={mesures.taillePetit}
      retard={retard}
    />
  );
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: LIEN_STATS }}
      accessibilityLabel={accessibilite(chiffres, heure)}
      style={{ ...carte, flexGap: ECART_LIGNES }}
    >
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-start', flexGap: ECART }}>
        {tuile('Total caisses', 0)}
        {tuile('On nous doit', 1, nbCreancesEnRetard)}
      </FlexWidget>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-start', flexGap: ECART }}>
        {tuile('Nous devons', 2, nbDettesEnRetard)}
        {tuile('Dépenses du mois', 3)}
      </FlexWidget>
      {mesures.avecPied ? (
        <Texte text={`Mis à jour ${heure}`} style={{ fontSize: 10, fontFamily: TEXTE, color: GRIS }} />
      ) : null}
    </FlexWidget>
  );
}
