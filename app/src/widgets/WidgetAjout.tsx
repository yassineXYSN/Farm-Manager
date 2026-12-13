import { FlexWidget, IconWidget, TextWidget } from 'react-native-android-widget';

// The five home-screen widgets (Android): one big button each, which opens
// its quick-add screen (features/rapide) or, for the pointage, the day's
// attendance, through the app's deep link. Printed
// like the app's sack labels: a bold field of color, an ink tag holding the
// icon, the action in heavy condensed letters. The icons and faces are the
// app's own, copied into the APK by the widget plugin (see app.json). Nothing
// is read from the database here: a widget never shows anything that could
// go stale.

export type NomWidget = 'AjoutCaisse' | 'AjoutVente' | 'AjoutAchat' | 'AjoutStock' | 'AjoutPointage';

type Couleur = `#${string}`;

interface Apparence {
  libelle: string;
  /** What the button records, under its name. */
  detail: string;
  /** Code point in MaterialCommunityIcons.ttf. */
  icone: string;
  fond: Couleur;
  texte: Couleur;
  /** The icon's tag: its fill and the glyph's color. */
  tag: Couleur;
  glyphe: Couleur;
  lien: string;
  /** What TalkBack reads. */
  acces: string;
}

const ENCRE: Couleur = '#15140F';
const JAUNE: Couleur = '#FFC629';
const BLANC: Couleur = '#FFFFFF';
// Two of the app's bands (theme.ts): the stock's green and the personnel's orange.
const VERT: Couleur = '#0E7C66';
const ORANGE: Couleur = '#E08A00';

export const WIDGETS: Record<NomWidget, Apparence> = {
  AjoutCaisse: {
    libelle: 'Caisse',
    detail: 'Dépense ou entrée',
    icone: String.fromCodePoint(0xf0cf4), // cash-register
    fond: JAUNE,
    texte: ENCRE,
    tag: ENCRE,
    glyphe: JAUNE,
    lien: 'gestionferme://ajout/caisse?depuis=widget',
    acces: 'Firemti : ajouter caisse',
  },
  AjoutVente: {
    libelle: 'Vente',
    detail: 'Nouvelle vente',
    icone: String.fromCodePoint(0xf1181), // basket-outline
    fond: ENCRE,
    texte: BLANC,
    tag: JAUNE,
    glyphe: ENCRE,
    lien: 'gestionferme://ajout/vente?depuis=widget',
    acces: 'Firemti : ajouter vente',
  },
  AjoutAchat: {
    libelle: 'Achat',
    detail: 'Nouvel approvisionnement',
    icone: String.fromCodePoint(0xf129b), // truck-delivery-outline
    fond: BLANC,
    texte: ENCRE,
    tag: ENCRE,
    glyphe: BLANC,
    lien: 'gestionferme://ajout/achat?depuis=widget',
    acces: 'Firemti : ajouter achat',
  },
  AjoutStock: {
    libelle: 'Stock',
    detail: 'Entrée ou sortie',
    icone: String.fromCodePoint(0xf0f81), // warehouse
    fond: VERT,
    texte: BLANC,
    tag: BLANC,
    glyphe: VERT,
    lien: 'gestionferme://ajout/stock?depuis=widget',
    acces: 'Firemti : noter une entrée ou une sortie de stock',
  },
  AjoutPointage: {
    libelle: 'Pointage',
    detail: 'Présence du jour',
    icone: String.fromCodePoint(0xf08a8), // clipboard-check-outline
    fond: ORANGE,
    texte: ENCRE,
    tag: ENCRE,
    glyphe: ORANGE,
    lien: 'gestionferme://ajout/pointage?depuis=widget',
    acces: "Firemti : pointer les employés aujourd'hui",
  },
};

export function WidgetAjout({ nom }: { nom: NomWidget }) {
  const { libelle, detail, icone, fond, texte, tag, glyphe, lien, acces } = WIDGETS[nom];
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: lien }}
      accessibilityLabel={acces}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: fond,
        borderRadius: 22,
        borderWidth: fond === BLANC ? 2 : 0,
        borderColor: ENCRE,
        flexDirection: 'row',
        alignItems: 'center',
        flexGap: 12,
        paddingHorizontal: 12,
      }}
    >
      <FlexWidget
        style={{
          width: 48,
          height: 48,
          borderRadius: 14,
          backgroundColor: tag,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <IconWidget font="MaterialCommunityIcons" icon={icone} size={28} style={{ color: glyphe }} />
      </FlexWidget>
      <FlexWidget style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
        <TextWidget
          text={`+ ${libelle.toUpperCase()}`}
          style={{ fontSize: 26, fontFamily: 'BarlowCondensed_800ExtraBold', color: texte }}
        />
        <TextWidget text={detail} style={{ fontSize: 12, fontFamily: 'Barlow_600SemiBold', color: texte }} />
      </FlexWidget>
    </FlexWidget>
  );
}
