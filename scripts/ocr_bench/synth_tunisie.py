"""Render typical Tunisian invoices, spoil them like phone photos, OCR them.

No real Tunisian invoice photo is in the repository yet, so this makes the
messiness the heuristics must survive: skew, keystone, blur, JPEG artefacts,
uneven light, noise — then Tesseract (fra) gives ML Kit-shaped lines with
boxes (tesseract_lines.py). The answers each document must give are in
attendus.json next to the fixtures.

    python scripts/ocr_bench/synth_tunisie.py IMAGES_DIR FIXTURES_DIR
"""

import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, str(Path(__file__).parent))
from tesseract_lines import ocr_page  # noqa: E402

FONTS = "/usr/share/fonts/truetype"
SANS = f"{FONTS}/dejavu/DejaVuSans.ttf"
BOLD = f"{FONTS}/dejavu/DejaVuSans-Bold.ttf"
MONO = f"{FONTS}/dejavu/DejaVuSansMono.ttf"
MONO_BOLD = f"{FONTS}/dejavu/DejaVuSansMono-Bold.ttf"
HAND = f"{FONTS}/freefont/FreeSansOblique.ttf"

A4 = (1654, 2339)  # 200 dpi


def render(size, items):
    page = Image.new("RGB", size, "white")
    draw = ImageDraw.Draw(page)
    for x, y, text, pt, font, *rest in items:
        colour = rest[0] if rest else (20, 20, 20)
        draw.text((x, y), text, font=ImageFont.truetype(font, pt), fill=colour)
    return page


def facture_agrisud():
    items = [
        (110, 110, "STE AGRI-SUD SARL", 58, BOLD),
        (110, 200, "Route de Gabès Km 4, 3003 Sfax", 28, SANS),
        (110, 240, "Tél : 74 234 567 - Fax : 74 234 568", 28, SANS),
        (110, 280, "MF : 1234567/A/M/000", 28, SANS),
        (1000, 120, "FACTURE N° 2026/0158", 40, BOLD),
        (1000, 200, "Sfax, le 12/09/2026", 30, SANS),
        (1000, 330, "Client : Ferme Ben Salah", 32, BOLD),
        (1000, 375, "Route de Mahdia Km 12", 28, SANS),
        (110, 470, "Réf BL : 4471 du 10/09/2026", 30, SANS),
        (110, 580, "Désignation", 28, BOLD), (800, 580, "Qté", 28, BOLD),
        (1000, 580, "P.U. HT", 28, BOLD), (1300, 580, "Montant HT", 28, BOLD),
        (110, 640, "Engrais DAP 50 kg", 28, SANS), (800, 640, "20", 28, SANS),
        (1000, 640, "95,000", 28, SANS), (1300, 640, "1 900,000", 28, SANS),
        (110, 690, "Ammonitre 33,5%", 28, SANS), (800, 690, "10", 28, SANS),
        (1000, 690, "62,500", 28, SANS), (1300, 690, "625,000", 28, SANS),
        (950, 900, "Total HT", 30, SANS), (1300, 900, "2 525,000", 30, SANS),
        (950, 950, "TVA 7 %", 30, SANS), (1300, 950, "176,750", 30, SANS),
        (950, 1000, "Timbre fiscal", 30, SANS), (1300, 1000, "1,000", 30, SANS),
        (950, 1050, "Total TTC", 30, SANS), (1300, 1050, "2 701,750", 30, SANS),
        (950, 1110, "Net à payer", 34, BOLD), (1300, 1110, "2 702,750", 34, BOLD),
        (110, 1300, "Arrêtée la présente facture à la somme de : deux mille sept cent", 26, SANS),
        (110, 1340, "deux dinars et 750 millimes", 26, SANS),
        (110, 2200, "RIB : 08 123 0001234567890 12 - BIAT Sfax", 24, SANS),
    ]
    return render(A4, items), {"date": "2026-09-12", "montant": 2702750, "bl": "4471", "fournisseur": "STE AGRI-SUD SARL"}


def ticket_agil():
    items = [
        (220, 40, "AGIL", 72, MONO_BOLD),
        (60, 150, "STATION AGIL EL MENZAH", 34, MONO),
        (60, 200, "Rte de Bizerte Km 7 Ariana", 28, MONO),
        (60, 240, "Tel 71 234 567", 28, MONO),
        (60, 320, "TICKET N° 004512", 30, MONO),
        (60, 365, "Date: 20/09/2026 Heure: 10:45", 28, MONO),
        (60, 420, "--------------------------", 28, MONO),
        (60, 470, "GASOIL", 30, MONO),
        (60, 515, "Qté : 50,00 L", 28, MONO),
        (60, 560, "Prix : 2,205", 28, MONO),
        (60, 605, "Montant : 110,250", 28, MONO),
        (60, 690, "TOTAL TND 110.250", 40, MONO_BOLD),
        (60, 770, "ESPECES 120.000", 28, MONO),
        (60, 815, "RENDU 9.750", 28, MONO),
        (60, 900, "MERCI DE VOTRE VISITE", 28, MONO),
    ]
    return render((640, 1000), items), {"date": "2026-09-20", "montant": 110250, "bl": None, "fournisseur": "STATION AGIL EL MENZAH"}


def bon_benamor():
    red = (170, 20, 20)
    items = [
        (110, 100, "ETS BEN AMOR", 56, BOLD),
        (110, 185, "Matériaux de construction - Quincaillerie", 26, SANS),
        (110, 222, "Av. Habib Bourguiba 4100 Médenine", 26, SANS),
        (110, 259, "Tél : 75 640 123", 26, SANS),
        (110, 350, "BON DE LIVRAISON", 44, BOLD),
        (1100, 355, "N° 004471", 40, BOLD, red),
        (110, 450, "Date : 15/09/2026", 34, HAND, (20, 30, 120)),
        (110, 510, "Doit : Ferme Ben Salah", 32, HAND, (20, 30, 120)),
        (110, 600, "Qté", 28, BOLD), (300, 600, "Désignation", 28, BOLD),
        (900, 600, "P.U.", 28, BOLD), (1200, 600, "Montant", 28, BOLD),
        (110, 660, "10", 32, HAND, (20, 30, 120)), (300, 660, "Sacs ciment", 32, HAND, (20, 30, 120)),
        (900, 660, "12,500", 32, HAND, (20, 30, 120)), (1200, 660, "125,000", 32, HAND, (20, 30, 120)),
        (110, 720, "2", 32, HAND, (20, 30, 120)), (300, 720, "Fer 12 mm", 32, HAND, (20, 30, 120)),
        (900, 720, "28,000", 32, HAND, (20, 30, 120)), (1200, 720, "56,000", 32, HAND, (20, 30, 120)),
        (900, 820, "Total", 34, BOLD), (1200, 820, "181,000", 36, HAND, (20, 30, 120)),
        (110, 1100, "Signature client", 26, SANS),
    ]
    return render(A4, items), {"date": "2026-09-15", "montant": 181000, "bl": "004471", "fournisseur": "ETS BEN AMOR"}


def facture_remise():
    items = [
        (110, 110, "HORTI PLUS", 60, BOLD),
        (110, 200, "Pépinière - Plants et semences", 28, SANS),
        (110, 240, "Zone industrielle, 8000 Nabeul", 28, SANS),
        (1000, 120, "Facture N° 88/2026", 38, BOLD),
        (1000, 190, "Date : 03/09/2026", 30, SANS),
        (1000, 235, "Échéance : 03/10/2026", 30, SANS),
        (1000, 300, "Code client : 004512", 28, SANS),
        (110, 450, "Plants tomate (plateau de 100)", 28, SANS), (1300, 450, "750,000", 28, SANS),
        (110, 500, "Semences piment 500 g", 28, SANS), (1300, 500, "500,000", 28, SANS),
        (950, 700, "Total brut", 30, SANS), (1300, 700, "1 250,000", 30, SANS),
        (950, 750, "Remise 5 %", 30, SANS), (1300, 750, "62,500", 30, SANS),
        (950, 800, "Net HT", 30, SANS), (1300, 800, "1 187,500", 30, SANS),
        (950, 850, "TVA 7 %", 30, SANS), (1300, 850, "83,125", 30, SANS),
        (950, 900, "Timbre", 30, SANS), (1300, 900, "1,000", 30, SANS),
        (950, 960, "Net à payer", 34, BOLD), (1300, 960, "1 271,625", 34, BOLD),
    ]
    return render(A4, items), {"date": "2026-09-03", "montant": 1271625, "bl": None, "fournisseur": "HORTI PLUS"}


def photo(page: Image.Image, seed: int) -> Image.Image:
    """A photo taken by hand: a little turned, keystoned, soft, light falling off, JPEG."""
    rng = random.Random(seed)
    w, h = page.size
    angle = rng.choice([-1, 1]) * rng.uniform(1.5, 3)
    page = page.rotate(angle, resample=Image.BICUBIC, expand=True, fillcolor=(235, 230, 220))
    w, h = page.size
    k = int(w * 0.03)
    page = page.transform((w, h), Image.QUAD, (k, 0, 0, h, w, h, w - k, 0), resample=Image.BICUBIC, fillcolor=(235, 230, 220))
    shade = Image.linear_gradient("L").resize((w, h)).point(lambda v: 150 + v * 105 // 255)
    page = Image.composite(page, Image.new("RGB", (w, h), (60, 55, 50)), shade)
    page = page.filter(ImageFilter.GaussianBlur(1.2))
    return page


def dim(page: Image.Image, seed: int) -> Image.Image:
    """Indoors, in a shed: darker, noisier, softer."""
    rng = random.Random(seed)
    page = page.point(lambda v: int(v * 0.72))
    noise = Image.effect_noise(page.size, 28).convert("RGB")
    page = Image.blend(page, noise, 0.12)
    page = page.filter(ImageFilter.GaussianBlur(rng.uniform(1.4, 1.8)))
    return page


def main():
    images_dir, fixtures_dir = Path(sys.argv[1]), Path(sys.argv[2])
    images_dir.mkdir(parents=True, exist_ok=True)
    fixtures_dir.mkdir(parents=True, exist_ok=True)
    attendus = {}
    for index, make in enumerate([facture_agrisud, ticket_agil, bon_benamor, facture_remise]):
        page, attendu = make()
        for variant, spoil in [("net", lambda p, s: p), ("photo", photo), ("sombre", dim)]:
            name = f"{make.__name__}-{variant}"
            image = spoil(page, index * 10 + len(variant))
            path = images_dir / f"{name}.jpg"
            image.save(path, quality=35 if variant != "net" else 90)
            reread = Image.open(path).convert("RGB")
            if reread.width < 1600:
                scale = 1600 / reread.width
                reread = reread.resize((1600, round(reread.height * scale)), Image.LANCZOS)
            fixture = {"source": path.name, "pages": [ocr_page(reread)]}
            (fixtures_dir / f"{name}.json").write_text(json.dumps(fixture, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            attendus[name] = attendu
            print(name, "->", len(fixture["pages"][0]["blocks"]), "blocks")
    (fixtures_dir / "attendus.json").write_text(json.dumps(attendus, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
