"""Draws the widget picker previews (assets/widgets/*.png) from the same
colors, icons and faces as src/widgets/WidgetAjout.tsx.

Run from app/:  python scripts/widget-previews.py   (needs Pillow)
"""
from PIL import Image, ImageDraw, ImageFont

SCALE = 2  # drawn at 2x then reduced, for smooth corners
W, H = 440, 200
ENCRE, JAUNE, BLANC = '#15140F', '#FFC629', '#FFFFFF'
MDI = 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf'
TITRE = 'node_modules/@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.ttf'
DETAIL = 'node_modules/@expo-google-fonts/barlow/600SemiBold/Barlow_600SemiBold.ttf'

WIDGETS = {
    'caisse': ('CAISSE', 'Dépense ou entrée', 0xF0CF4, JAUNE, ENCRE, ENCRE, JAUNE),
    'vente': ('VENTE', 'Nouvelle vente', 0xF1181, ENCRE, BLANC, JAUNE, ENCRE),
    'achat': ('ACHAT', 'Nouvel approvisionnement', 0xF129B, BLANC, ENCRE, ENCRE, BLANC),
}


def s(value):
    return int(value * SCALE)


for nom, (libelle, detail, icone, fond, texte, tag, glyphe) in WIDGETS.items():
    image = Image.new('RGBA', (s(W), s(H)), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    bord = 4 if fond == BLANC else 0
    draw.rounded_rectangle((0, 0, s(W) - 1, s(H) - 1), radius=s(44), fill=fond, outline=ENCRE if bord else None, width=s(bord))
    # The icon's ink tag.
    x0, y0, taille = 28, (H - 96) / 2, 96
    draw.rounded_rectangle((s(x0), s(y0), s(x0 + taille), s(y0 + taille)), radius=s(28), fill=tag)
    glyph_font = ImageFont.truetype(MDI, s(58))
    draw.text((s(x0 + taille / 2), s(y0 + taille / 2)), chr(icone), font=glyph_font, fill=glyphe, anchor='mm')
    # "+ CAISSE" and what it records.
    tx = x0 + taille + 24
    draw.text((s(tx), s(H / 2 + 6)), f'+ {libelle}', font=ImageFont.truetype(TITRE, s(60)), fill=texte, anchor='ls')
    draw.text((s(tx), s(H / 2 + 40)), detail, font=ImageFont.truetype(DETAIL, s(22)), fill=texte, anchor='ls')
    image.resize((W, H), Image.LANCZOS).save(f'assets/widgets/{nom}.png')
    print('assets/widgets/%s.png' % nom)
