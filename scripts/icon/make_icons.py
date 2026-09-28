"""Build the Android adaptive icon and the notification icon from the logo.

    python3 scripts/icon/make_icons.py        (needs Pillow and numpy)

Source: scripts/icon/logo.png, the Firemti logo on a transparent background
(cut from the splash image of the rename commit, its largest copy).
Writes into app/assets/:

- android-icon-foreground.png: the logo, its smallest enclosing circle
  centred on the canvas with a radius of 0.29 of its side. Android's safe
  zone is the 66 dp circle of the 108 dp canvas (radius 0.306): launchers
  mask the icon to a circle, a squircle, a rounded square or a teardrop
  inside the 72 dp viewport (radius 0.333) and move the layer a little when
  they animate it, so anything past 0.306 can be cut.
- android-icon-monochrome.png: the same logo as one colour for Android 13+
  themed icons — the dark strokes (leaves, phone, chart, tractor, tiles) are
  kept, the light areas (phone screen, sky, sun, glyphs) are holes. Same
  geometry as the foreground.
- splash-icon.png: the logo placed the same way on 1024 px, for
  expo-splash-screen. Android 12+ shows it in a circle of 2/3 of the image
  (radius 0.333), like a launcher's circle mask.
- icon.png: the logo centred on white, 1024 px, a little larger (radius
  0.38): the iOS icon, masked to a rounded square, and Android's icon before
  adaptive icons.
- notification-icon.png: that glyph filling a 96 px square, white on
  transparent — Android draws a notification's small icon from its alpha only.

Then it prints how far the artwork reaches and renders a check sheet under the
four launcher masks (scratch directory given as the first argument, if any).
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "app" / "assets"
SIZE = 512
RAYON = 0.29  # of the canvas side; safe zone 0.306, circle mask 0.333


def cercle_englobant(points: np.ndarray) -> tuple[float, float, float]:
    """Smallest circle around the points (Welzl, iterative on the hull)."""
    from random import Random

    pts = [tuple(p) for p in points]
    Random(1).shuffle(pts)

    def de2(a, b):
        (ax, ay), (bx, by) = a, b
        return (ax + bx) / 2, (ay + by) / 2, ((ax - bx) ** 2 + (ay - by) ** 2) ** 0.5 / 2

    def de3(a, b, c):
        (ax, ay), (bx, by), (cx, cy) = a, b, c
        d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
        if abs(d) < 1e-9:
            return max((de2(a, b), de2(a, c), de2(b, c)), key=lambda t: t[2])
        ux = ((ax**2 + ay**2) * (by - cy) + (bx**2 + by**2) * (cy - ay) + (cx**2 + cy**2) * (ay - by)) / d
        uy = ((ax**2 + ay**2) * (cx - bx) + (bx**2 + by**2) * (ax - cx) + (cx**2 + cy**2) * (bx - ax)) / d
        return ux, uy, ((ax - ux) ** 2 + (ay - uy) ** 2) ** 0.5

    def dedans(c, p):
        return (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 <= c[2] ** 2 + 1e-6

    c = (pts[0][0], pts[0][1], 0.0)
    for i, p in enumerate(pts):
        if dedans(c, p):
            continue
        c = (p[0], p[1], 0.0)
        for j, q in enumerate(pts[:i]):
            if dedans(c, q):
                continue
            c = de2(p, q)
            for r in pts[:j]:
                if not dedans(c, r):
                    c = de3(p, q, r)
    return c


def contour(alpha: np.ndarray) -> np.ndarray:
    """Pixels of the artwork that touch transparency (enough for the circle)."""
    a = alpha > 16
    bord = a & ~(np.roll(a, 1, 0) & np.roll(a, -1, 0) & np.roll(a, 1, 1) & np.roll(a, -1, 1))
    ys, xs = np.nonzero(bord)
    # pixel corners, so the circle covers whole pixels
    return np.concatenate([np.stack([xs + dx, ys + dy], 1) for dx in (0, 1) for dy in (0, 1)])


def placer(logo: Image.Image, cote: int = SIZE, rayon: float = RAYON) -> Image.Image:
    alpha = np.array(logo)[:, :, 3]
    cx, cy, r = cercle_englobant(contour(alpha))
    echelle = rayon * cote / r
    w, h = round(logo.width * echelle), round(logo.height * echelle)
    petit = logo.resize((w, h), Image.LANCZOS)
    toile = Image.new("RGBA", (cote, cote), (0, 0, 0, 0))
    toile.alpha_composite(petit, (round(cote / 2 - cx * echelle), round(cote / 2 - cy * echelle)))
    return toile


def monochrome(fg: Image.Image) -> Image.Image:
    a = np.array(fg).astype(float) / 255
    r, g, b, alpha = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    ink = lum < 0.55
    # the orange cart tile is lighter than the threshold: keep its saturated
    # orange, but not the sun's (top left, above the fields)
    orange = (r > 0.8) & (g > 0.45) & (g < 0.75) & (b < 0.3)
    ys = np.arange(SIZE)[:, None].repeat(SIZE, 1)
    ink |= orange & (ys > SIZE * 0.45)
    out = np.zeros((SIZE, SIZE, 4), np.uint8)
    out[..., :3] = 255
    out[..., 3] = np.where(ink, alpha * 255, 0).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def mesure(im: Image.Image) -> float:
    alpha = np.array(im)[:, :, 3]
    ys, xs = np.nonzero(alpha > 16)
    c = (im.width - 1) / 2
    return float(np.sqrt((xs - c) ** 2 + (ys - c) ** 2).max() / im.width)


def masque(kind: str) -> Image.Image:
    r, c = 36 / 108 * SIZE, SIZE / 2
    m = Image.new("L", (SIZE, SIZE), 0)
    d = ImageDraw.Draw(m)
    if kind == "cercle":
        d.ellipse([c - r, c - r, c + r, c + r], fill=255)
    elif kind == "squircle":
        yy, xx = np.mgrid[0:SIZE, 0:SIZE]
        m = Image.fromarray((((abs(xx - c) / r) ** 4 + (abs(yy - c) / r) ** 4) <= 1).astype(np.uint8) * 255)
    elif kind == "carre arrondi":
        d.rounded_rectangle([c - r, c - r, c + r, c + r], radius=r * 0.35, fill=255)
    else:  # goutte
        d.rounded_rectangle([c - r, c - r, c + r, c + r], radius=r, fill=255)
        d.rectangle([c, c, c + r, c + r], fill=255)
    return m


def main() -> None:
    logo = Image.open(Path(__file__).with_name("logo.png")).convert("RGBA")
    fg = placer(logo)
    mono = monochrome(fg)
    fg.save(ASSETS / "android-icon-foreground.png", optimize=True)
    splash = placer(logo, 1024)
    splash.save(ASSETS / "splash-icon.png", optimize=True)
    icone = Image.new("RGBA", (1024, 1024), (255, 255, 255, 255))
    icone.alpha_composite(placer(logo, 1024, 0.38))
    icone.convert("RGB").save(ASSETS / "icon.png", optimize=True)
    mono.save(ASSETS / "android-icon-monochrome.png", optimize=True)

    glyphe = mono.crop(mono.getbbox())
    cote = max(glyphe.size)
    carre = Image.new("RGBA", (cote, cote), (255, 255, 255, 0))
    carre.alpha_composite(glyphe, ((cote - glyphe.width) // 2, (cote - glyphe.height) // 2))
    carre.resize((96, 96), Image.LANCZOS).save(ASSETS / "notification-icon.png", optimize=True)

    print(f"foreground: artwork reaches {mesure(fg):.3f} of the side (safe zone 0.306, circle mask 0.333)")
    print(f"monochrome: artwork reaches {mesure(mono):.3f}")
    print(f"splash: artwork reaches {mesure(splash):.3f} (Android 12+ splash circle 0.333)")

    if len(sys.argv) > 1:
        bg = Image.open(ASSETS / "android-icon-background.png").convert("RGBA").resize((SIZE, SIZE))
        plein = bg.copy()
        plein.alpha_composite(fg)
        cases = []
        for kind in ("cercle", "squircle", "carre arrondi", "goutte"):
            for image, fond in ((plein, None), (mono, (70, 90, 70, 255))):
                t = Image.new("RGBA", (SIZE, SIZE), (40, 40, 40, 255))
                src = image
                if fond:
                    src = Image.new("RGBA", (SIZE, SIZE), fond)
                    src.alpha_composite(mono)
                t.paste(src, (0, 0), masque(kind))
                d = ImageDraw.Draw(t)
                r = 33 / 108 * SIZE
                d.ellipse([SIZE / 2 - r] * 2 + [SIZE / 2 + r] * 2, outline=(255, 0, 0, 255), width=2)
                cases.append(t)
        feuille = Image.new("RGBA", (SIZE * 4 + 45, SIZE * 2 + 15), (255, 255, 255, 255))
        for i, t in enumerate(cases):
            feuille.paste(t, ((i // 2) * (SIZE + 15), (i % 2) * (SIZE + 15)))
        feuille.save(Path(sys.argv[1]) / "icon_masks.png")


if __name__ == "__main__":
    main()
