"""The widget picker's previews of the three home-screen widgets.

Draws app/assets/widgets/{caisse,vente,achat}.png as the widgets look
(src/widgets/WidgetAjout.tsx: colour, icon, "+ Caisse", "Firemti"), with the
app's own icon font. Run from the repository root: python scripts/widgets/make_previews.py
"""
import os

from PIL import Image, ImageDraw, ImageFont

RACINE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ICONES = os.path.join(RACINE, 'app/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf')
SORTIE = os.path.join(RACINE, 'app/assets/widgets')
GRAS = next(
    chemin
    for chemin in [
        'C:/Windows/Fonts/segoeuib.ttf',
        'C:/Windows/Fonts/arialbd.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    ]
    if os.path.exists(chemin)
)

WIDGETS = [
    ('caisse', 'Caisse', 0xF0CF4, '#2F6B3A'),
    ('vente', 'Vente', 0xF1044, '#6A2C70'),
    ('achat', 'Achat', 0xF053E, '#8A4B08'),
]

# 2 × 1 cells, drawn at 3× (a 1080 px wide phone).
LARGEUR, HAUTEUR, ECHELLE = 440, 200, 1


def dessiner(nom: str, libelle: str, code: int, couleur: str) -> None:
    image = Image.new('RGBA', (LARGEUR, HAUTEUR), (0, 0, 0, 0))
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((0, 0, LARGEUR - 1, HAUTEUR - 1), radius=64, fill=couleur)
    icone = ImageFont.truetype(ICONES, 96)
    titre = ImageFont.truetype(GRAS, 60)
    petit = ImageFont.truetype(GRAS, 30)
    texte = f'+ {libelle}'
    l_icone = d.textbbox((0, 0), chr(code), font=icone)[2]
    l_texte = d.textbbox((0, 0), texte, font=titre)[2]
    x = (LARGEUR - (l_icone + 24 + l_texte)) // 2
    d.text((x, HAUTEUR // 2), chr(code), font=icone, fill='white', anchor='lm')
    d.text((x + l_icone + 24, HAUTEUR // 2 - 18), texte, font=titre, fill='white', anchor='lm')
    d.text((x + l_icone + 26, HAUTEUR // 2 + 40), 'Firemti', font=petit, fill=(255, 255, 255, 204), anchor='lm')
    image.save(os.path.join(SORTIE, f'{nom}.png'), optimize=True)


if __name__ == '__main__':
    os.makedirs(SORTIE, exist_ok=True)
    for widget in WIDGETS:
        dessiner(*widget)
    print('ok', SORTIE)
