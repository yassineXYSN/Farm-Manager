"""The widget picker's previews of the home-screen widgets.

Draws app/assets/widgets/<name>.png as the widgets look (src/widgets/WidgetAjout.tsx:
a field of colour, an icon in a tag, "+ NAME" in Barlow Condensed, a line of detail in
Barlow), with the app's own icon font and faces. 2 x 1 cells drawn at 2x.
The "stats" preview (src/widgets/WidgetStats.tsx, 4 x 2 cells) is an ink card of four
sample figures, laid out as mesuresStats.ts does for a 280 x 130 dp widget.

Run from the repository root:
    python scripts/widgets/make_previews.py            # every widget
    python scripts/widgets/make_previews.py stock      # only the named ones
    python scripts/widgets/make_previews.py stock --out /tmp/previews   # elsewhere
"""
import argparse
import os

from PIL import Image, ImageDraw, ImageFont

RACINE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NODE = os.path.join(RACINE, 'app/node_modules')
ICONES = os.path.join(NODE, '@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf')
TITRE = os.path.join(NODE, '@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.ttf')
DETAIL = os.path.join(NODE, '@expo-google-fonts/barlow/600SemiBold/Barlow_600SemiBold.ttf')

ENCRE, JAUNE, BLANC, VERT, ORANGE = '#15140F', '#FFC629', '#FFFFFF', '#0E7C66', '#E08A00'

# name, "+ NAME", detail, icon code point, field, text, tag, glyph (as in WidgetAjout.tsx)
WIDGETS = [
    ('caisse', 'Caisse', 'Dépense ou entrée', 0xF0CF4, JAUNE, ENCRE, ENCRE, JAUNE),
    ('vente', 'Vente', 'Nouvelle vente', 0xF1181, ENCRE, BLANC, JAUNE, ENCRE),
    ('achat', 'Achat', 'Nouvel approvisionnement', 0xF129B, BLANC, ENCRE, ENCRE, BLANC),
    ('stock', 'Stock', 'Entrée ou sortie', 0xF0F81, VERT, BLANC, BLANC, VERT),
    ('pointage', 'Pointage', 'Présence du jour', 0xF08A8, ORANGE, ENCRE, ENCRE, ORANGE),
]

LARGEUR, HAUTEUR = 440, 200

# --- "Chiffres" (stats): the widget at 280 x 130 dp, drawn at 2x ---
ROUGE, GRIS = '#FF7A6B', '#B8B4A8'
NBSP = ' '
STATS_DP = (280, 130)
# label, sample amount, late credits, as WidgetStats.tsx lays them out (two columns, two rows).
STATS_TUILES = [
    [('Total caisses', f'12{NBSP}345,250{NBSP}DT', 0), ('On nous doit', f'4{NBSP}800,000{NBSP}DT', 0)],
    [('Nous devons', f'1{NBSP}650,500{NBSP}DT', 2), ('Dépenses du mois', f'2{NBSP}140,000{NBSP}DT', 0)],
]


def dessiner(sortie: str, nom: str, libelle: str, detail: str, code: int, fond: str, texte: str, tag: str, glyphe: str) -> None:
    # Drawn at 4x and shrunk, for smooth edges.
    k = 4
    image = Image.new('RGBA', (LARGEUR * k, HAUTEUR * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((0, 0, LARGEUR * k - 1, HAUTEUR * k - 1), radius=44 * k, fill=fond)
    if fond == BLANC:
        d.rounded_rectangle((0, 0, LARGEUR * k - 1, HAUTEUR * k - 1), radius=44 * k, outline=ENCRE, width=4 * k)
    d.rounded_rectangle((28 * k, 52 * k, 122 * k, 148 * k), radius=28 * k, fill=tag)
    d.text((75 * k, 100 * k), chr(code), font=ImageFont.truetype(ICONES, 58 * k), fill=glyphe, anchor='mm')
    d.text((148 * k, 85 * k), f'+ {libelle.upper()}', font=ImageFont.truetype(TITRE, 58 * k), fill=texte, anchor='lm')
    d.text((148 * k, 133 * k), detail, font=ImageFont.truetype(DETAIL, 25 * k), fill=texte, anchor='lm')
    image.resize((LARGEUR, HAUTEUR), Image.LANCZOS).save(os.path.join(sortie, f'{nom}.png'), optimize=True)


def dessiner_stats(sortie: str) -> None:
    k, echelle = 4, 2  # supersampling, then dp -> px of the saved file
    f = k * echelle
    largeur, hauteur = STATS_DP
    image = Image.new('RGBA', (largeur * f, hauteur * f), (0, 0, 0, 0))
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((0, 0, largeur * f - 1, hauteur * f - 1), radius=22 * f, fill=ENCRE)
    petit, figure, ligne = 11, 21, 1.2
    pad_h, ecart, ecart_lignes = 12, 8, 4
    colonne = (largeur - 2 * pad_h - ecart) // 2
    hauteurs = [petit * ligne + figure * ligne + (petit * ligne if any(t[2] for t in rangee) else 0) for rangee in STATS_TUILES]
    pied = 10 * ligne
    haut = (hauteur - (sum(hauteurs) + pied + 2 * ecart_lignes)) / 2
    for i, rangee in enumerate(STATS_TUILES):
        for j, (libelle, montant, retard) in enumerate(rangee):
            x = pad_h + j * (colonne + ecart)
            d.text((x * f, (haut + petit) * f), libelle, font=ImageFont.truetype(DETAIL, petit * f), fill=JAUNE, anchor='ls')
            d.text((x * f, (haut + petit * ligne + figure) * f), montant, font=ImageFont.truetype(TITRE, figure * f), fill=BLANC, anchor='ls')
            if retard:
                d.text((x * f, (haut + petit * ligne + figure * ligne + petit) * f), f'dont {retard} en retard', font=ImageFont.truetype(DETAIL, petit * f), fill=ROUGE, anchor='ls')
        haut += hauteurs[i] + ecart_lignes
    d.text((pad_h * f, (haut + 10) * f), 'Mis à jour 14:32', font=ImageFont.truetype(DETAIL, 10 * f), fill=GRIS, anchor='ls')
    image.resize((largeur * echelle, hauteur * echelle), Image.LANCZOS).save(os.path.join(sortie, 'stats.png'), optimize=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('noms', nargs='*', help='the widgets to draw (default: all)')
    parser.add_argument('--out', default=os.path.join(RACINE, 'app/assets/widgets'))
    args = parser.parse_args()
    os.makedirs(args.out, exist_ok=True)
    for nom, libelle, detail, code, fond, texte, tag, glyphe in WIDGETS:
        if not args.noms or nom in args.noms:
            dessiner(args.out, nom, libelle, detail, code, fond, texte, tag, glyphe)
    if not args.noms or 'stats' in args.noms:
        dessiner_stats(args.out)
    print('ok', args.out)
