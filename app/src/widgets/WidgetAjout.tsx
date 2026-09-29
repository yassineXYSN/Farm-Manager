import { FlexWidget, IconWidget, TextWidget } from 'react-native-android-widget';

// The three home-screen widgets (Android): one big button each, which opens
// its quick-add screen (features/rapide) through the app's deep link. The
// icons are the app's own (Material Community Icons, the font copied into the
// APK by the widget plugin, see app.json). Nothing is read from the database
// here: a widget never shows anything that could go stale.

export type NomWidget = 'AjoutCaisse' | 'AjoutVente' | 'AjoutAchat';

interface Apparence {
  libelle: string;
  /** Code point in MaterialCommunityIcons.ttf. */
  icone: string;
  couleur: `#${string}`;
  lien: string;
}

export const WIDGETS: Record<NomWidget, Apparence> = {
  AjoutCaisse: { libelle: 'Caisse', icone: String.fromCodePoint(0xf0cf4), couleur: '#2F6B3A', lien: 'gestionferme://ajout/caisse?depuis=widget' },
  AjoutVente: { libelle: 'Vente', icone: String.fromCodePoint(0xf1044), couleur: '#6A2C70', lien: 'gestionferme://ajout/vente?depuis=widget' },
  AjoutAchat: { libelle: 'Achat', icone: String.fromCodePoint(0xf053e), couleur: '#8A4B08', lien: 'gestionferme://ajout/achat?depuis=widget' },
};

export function WidgetAjout({ nom }: { nom: NomWidget }) {
  const { libelle, icone, couleur, lien } = WIDGETS[nom];
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: lien }}
      accessibilityLabel={`Firemti : ajouter ${libelle.toLowerCase()}`}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: couleur,
        borderRadius: 24,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        flexGap: 10,
        paddingHorizontal: 12,
      }}
    >
      <IconWidget font="MaterialCommunityIcons" icon={icone} size={34} style={{ color: '#FFFFFF' }} />
      <FlexWidget style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
        <TextWidget text={`+ ${libelle}`} style={{ fontSize: 22, fontWeight: 'bold', color: '#FFFFFF' }} />
        <TextWidget text="Firemti" style={{ fontSize: 12, color: '#FFFFFFCC' }} />
      </FlexWidget>
    </FlexWidget>
  );
}
