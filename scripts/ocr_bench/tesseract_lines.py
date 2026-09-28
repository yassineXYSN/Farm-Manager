"""Turn invoice images / PDFs into ML Kit-shaped OCR fixtures, with Tesseract.

ML Kit only runs on the phone, so the cloud / CI sessions use Tesseract as a
stand-in: same shape as @react-native-ml-kit/text-recognition's result
(blocks → lines, each with its text and bounding box), different engine and
different mistakes. The phone's own ML Kit text comes from the app's
"Partager le texte" during a walkthrough.

    pip install pillow pymupdf        # tesseract-ocr + tesseract-ocr-fra from apt
    python scripts/ocr_bench/tesseract_lines.py OUT_DIR FILE...

Writes OUT_DIR/<name>.json = {"source": name, "pages": [{"width", "height",
"text", "blocks": [{"text", "frame", "lines": [{"text", "frame"}]}]}]}.
PDFs: the first 3 pages, rendered 2000 px wide like the app does.
"""

import csv
import io
import json
import re
import subprocess
import sys
from pathlib import Path

import pymupdf
from PIL import Image, ImageOps

MIN_WIDTH = 1600
PDF_WIDTH = 2000
MAX_PDF_PAGES = 3


def pages_of(path: Path):
    if path.suffix.lower() == ".pdf":
        with pymupdf.open(path) as pdf:
            for page in list(pdf)[:MAX_PDF_PAGES]:
                zoom = PDF_WIDTH / page.rect.width
                pixmap = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom))
                yield Image.open(io.BytesIO(pixmap.tobytes("png"))).convert("RGB")
    else:
        image = Image.open(path).convert("RGB")
        if image.width < MIN_WIDTH:
            scale = MIN_WIDTH / image.width
            image = image.resize((MIN_WIDTH, round(image.height * scale)), Image.LANCZOS)
        yield image


def frame(boxes):
    left = min(b[0] for b in boxes)
    top = min(b[1] for b in boxes)
    right = max(b[0] + b[2] for b in boxes)
    bottom = max(b[1] + b[3] for b in boxes)
    return {"left": left, "top": top, "width": right - left, "height": bottom - top}


def ocr_page(image: Image.Image):
    # ML Kit copes with grey paper and falling light; Tesseract needs the
    # contrast stretched first (as the document scanner does before OCR).
    buffer = io.BytesIO()
    ImageOps.autocontrast(image.convert("L"), cutoff=1).save(buffer, format="PNG")
    tsv = subprocess.run(
        # Sauvola (local) thresholding: a photo's light falls off across the page.
        ["tesseract", "stdin", "stdout", "-l", "fra+eng", "--psm", "3", "-c", "thresholding_method=2", "tsv"],
        input=buffer.getvalue(),
        capture_output=True,
        check=True,
    ).stdout.decode("utf-8")
    blocks: dict = {}
    for row in csv.DictReader(io.StringIO(tsv), delimiter="\t", quoting=csv.QUOTE_NONE):
        text = (row.get("text") or "").strip()
        if row["level"] != "5" or not text:
            continue
        block_key = (int(row["block_num"]), int(row["par_num"]))
        line_key = int(row["line_num"])
        box = (int(row["left"]), int(row["top"]), int(row["width"]), int(row["height"]))
        blocks.setdefault(block_key, {}).setdefault(line_key, []).append((text, box))
    out = []
    for block_key in sorted(blocks):
        lines = []
        for line_key in sorted(blocks[block_key]):
            words = blocks[block_key][line_key]
            lines.append({"text": " ".join(w for w, _ in words), "frame": frame([b for _, b in words])})
        out.append(
            {
                "text": "\n".join(line["text"] for line in lines),
                "frame": frame(
                    [(l["frame"]["left"], l["frame"]["top"], l["frame"]["width"], l["frame"]["height"]) for l in lines]
                ),
                "lines": lines,
            }
        )
    return {
        "width": image.width,
        "height": image.height,
        "text": "\n".join(block["text"] for block in out),
        "blocks": out,
    }


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def main():
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    for arg in sys.argv[2:]:
        path = Path(arg)
        result = {"source": path.name, "pages": [ocr_page(image) for image in pages_of(path)]}
        target = out_dir / f"{slug(path.name)}.json"
        target.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"{path.name} -> {target} ({sum(len(p['blocks']) for p in result['pages'])} blocks)")


if __name__ == "__main__":
    main()
