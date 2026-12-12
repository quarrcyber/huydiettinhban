"""
Imploding Kittens Expansion (20 cards) PDF Asset Extractor.
Extracts native embedded card images directly from the 6-page PDF (lossless 685x1028),
classifies them into:
  - expansions/imploding/assets/cards/<category>/<filename>
  - apps/web/public/assets/expansions/imploding/<category>/<filename>
Verifies that all card backs match Original Edition's canonical card-back-01.png
(no duplicate back stored; expansion shares /assets/cards/backs/card-back-01.png).
Generates expansions/imploding/assets/asset-manifest.json and a visual contact sheet
(tools/asset-extract/contact-sheet-imploding.{png,html}).
"""

from __future__ import annotations

import hashlib
import io
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw
import pymupdf

DEFAULT_PDF = Path(
    r"C:\Users\dangk\.gemini\antigravity\brain\e1dee3c6-cdad-49b7-a54f-e3a4955b353b\.user_uploaded\media_1797049110953_38b112af.pdf"
)
REPO_ROOT = Path(__file__).resolve().parents[2]
EXP_ASSETS_DIR = REPO_ROOT / "expansions" / "imploding" / "assets"
EXP_CARDS_DIR = EXP_ASSETS_DIR / "cards"
PUBLIC_EXP_DIR = REPO_ROOT / "apps" / "web" / "public" / "assets" / "expansions" / "imploding"
ORIGINAL_BACK_PATH = REPO_ROOT / "apps" / "web" / "public" / "assets" / "cards" / "backs" / "card-back-01.png"
MANIFEST_PATH = EXP_ASSETS_DIR / "asset-manifest.json"
CONTACT_HTML = Path(__file__).resolve().parent / "contact-sheet-imploding.html"
CONTACT_PNG = Path(__file__).resolve().parent / "contact-sheet-imploding.png"

# Exact row-major card sequence across odd pages (1, 3, 5) — 20 front cards.
# Each tuple: (cardType, folder, file_prefix)
CARD_SEQUENCE: list[tuple[str, str, str]] = [
    # Page 1 (9): 1 Imploding Kitten + 4 Alter the Future + 4 Reverse
    ("imploding_kitten", "imploding-kitten", "imploding-kitten"),
    *[("alter_the_future", "alter-the-future", "alter-the-future")] * 4,
    *[("reverse", "reverse", "reverse")] * 4,
    # Page 3 (9): 4 Draw From the Bottom + 3 Targeted Attack + 2 Feral Cat
    *[("draw_from_bottom", "draw-from-bottom", "draw-from-bottom")] * 4,
    *[("targeted_attack", "targeted-attack", "targeted-attack")] * 3,
    *[("feral_cat", "feral-cat", "feral-cat")] * 2,
    # Page 5 (2): 2 Feral Cat
    *[("feral_cat", "feral-cat", "feral-cat")] * 2,
]

CARD_W, CARD_H = 685, 1028


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def extract_all(pdf_path: Path) -> None:
    if not pdf_path.exists():
        raise FileNotFoundError(f"PDF not found: {pdf_path}")

    EXP_CARDS_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_EXP_DIR.mkdir(parents=True, exist_ok=True)

    doc = pymupdf.open(pdf_path)
    if len(doc) != 6:
        raise ValueError(f"Expected 6-page Imploding Kittens PDF, got {len(doc)} pages")

    # 1. Collect all 20 front card placements across odd pages (1, 3, 5)
    front_placements: list[tuple[int, dict]] = []
    for pno in range(1, 6, 2):
        page = doc[pno - 1]
        cards = [
            info
            for info in page.get_image_info(xrefs=True)
            if info["width"] == CARD_W and info["height"] == CARD_H
        ]
        # Sort top-to-bottom (row), then left-to-right (col)
        cards.sort(key=lambda i: (round(i["bbox"][1], 1), round(i["bbox"][0], 1)))
        for info in cards:
            front_placements.append((pno, info))

    if len(front_placements) != len(CARD_SEQUENCE):
        raise RuntimeError(
            f"Expected {len(CARD_SEQUENCE)} front cards, found {len(front_placements)}"
        )

    # 2. Extract front cards to both expansions/imploding/assets/cards and apps/web/public/assets/expansions/imploding
    counters: dict[str, int] = {}
    seen_hashes: dict[str, str] = {}
    assets: list[dict] = []
    thumbs: list[tuple[str, Image.Image]] = []

    for (pno, info), (card_type, folder, prefix) in zip(front_placements, CARD_SEQUENCE):
        counters[prefix] = counters.get(prefix, 0) + 1
        idx = counters[prefix]
        filename = f"{prefix}-{idx:02d}.png"
        asset_id = f"{prefix}-{idx:02d}"

        raw = doc.extract_image(info["xref"])
        img = Image.open(io.BytesIO(raw["image"])).convert("RGB")
        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        png_bytes = buf.getvalue()

        for base_dir in (EXP_CARDS_DIR, PUBLIC_EXP_DIR):
            dest_dir = base_dir / folder
            dest_dir.mkdir(parents=True, exist_ok=True)
            (dest_dir / filename).write_bytes(png_bytes)

        h = sha256_bytes(png_bytes)
        dup_of = seen_hashes.get(h)
        if dup_of is None:
            seen_hashes[h] = asset_id

        bbox = [round(v, 2) for v in info["bbox"]]
        assets.append(
            {
                "assetId": asset_id,
                "cardType": card_type,
                "category": folder,
                "filename": filename,
                "path": f"/assets/expansions/imploding/{folder}/{filename}",
                "pluginPath": f"expansions/imploding/assets/cards/{folder}/{filename}",
                "sourcePdfPage": pno,
                "cropCoordinates": {"x0": bbox[0], "y0": bbox[1], "x1": bbox[2], "y1": bbox[3]},
                "width": img.width,
                "height": img.height,
                "format": "png",
                "sha256": h,
                "duplicateOf": dup_of,
                "extractionStatus": "extracted",
            }
        )
        thumbs.append((asset_id, img))

    # 3. Verify all card backs across even pages (2, 4, 6) match Original's card-back-01.png
    back_hashes: set[str] = set()
    back_count = 0
    for pno in range(2, 7, 2):
        page = doc[pno - 1]
        backs = [
            info
            for info in page.get_image_info(xrefs=True)
            if info["width"] == CARD_W and info["height"] == CARD_H
        ]
        for info in backs:
            back_count += 1
            raw = doc.extract_image(info["xref"])
            img = Image.open(io.BytesIO(raw["image"])).convert("RGB")
            buf = io.BytesIO()
            img.save(buf, format="PNG", optimize=True)
            back_hashes.add(sha256_bytes(buf.getvalue()))

    orig_back_hash = sha256_bytes(ORIGINAL_BACK_PATH.read_bytes()) if ORIGINAL_BACK_PATH.exists() else None
    back_matches_original = orig_back_hash is not None and back_hashes == {orig_back_hash}

    # 4. Write asset-manifest.json
    manifest = {
        "schemaVersion": "1.0.0",
        "edition": "imploding",
        "sourcePdf": "imploding-kittens-20-card.pdf",
        "extractionMethod": "native-embedded-image",
        "totalFrontCards": len(front_placements),
        "uniqueFrontArtworks": len(seen_hashes),
        "totalBackInstancesVerified": back_count,
        "uniqueBackArtworks": len(back_hashes),
        "backMatchesOriginal": back_matches_original,
        "cardBack": "/assets/cards/backs/card-back-01.png",
        "assets": assets,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # 5. Build contact sheet PNG (5 columns x 4 rows) + HTML
    cols = 5
    tw, th = 180, 270
    pad, label_h = 12, 26
    rows = (len(thumbs) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (tw + pad) + pad, rows * (th + label_h + pad) + pad), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    for idx, (label, img) in enumerate(thumbs):
        r, c = divmod(idx, cols)
        x = pad + c * (tw + pad)
        y = pad + r * (th + label_h + pad)
        sheet.paste(img.resize((tw, th), Image.Resampling.LANCZOS), (x, y))
        draw.text((x + 2, y + th + 5), label[:26], fill=(248, 250, 252))
    sheet.save(CONTACT_PNG, format="PNG", optimize=True)

    html_items = []
    for a in assets:
        rel = f"../../apps/web/public{a['path']}"
        html_items.append(
            f'<figure><img src="{rel}" alt="{a["assetId"]}" loading="lazy">'
            f'<figcaption><strong>{a["assetId"]}</strong><br>p.{a["sourcePdfPage"]} · {a["width"]}×{a["height"]}</figcaption></figure>'
        )
    CONTACT_HTML.write_text(
        "<!doctype html><html lang='vi'><head><meta charset='utf-8'><title>Imploding Kittens Contact Sheet</title>"
        "<style>body{background:#0f172a;color:#f8fafc;font-family:system-ui;margin:20px}"
        ".grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:14px}"
        "figure{margin:0;background:#192134;padding:8px;border-radius:10px;text-align:center}"
        "img{width:100%;border-radius:8px;display:block}figcaption{font-size:12px;margin-top:6px;color:#cbd5e1}</style>"
        f"</head><body><h1>Imploding Kittens — Contact Sheet ({len(assets)} front cards)</h1>"
        f"<p>Front: {len(front_placements)} ({len(seen_hashes)} unique) · Backs verified: {back_count} "
        f"(matches Original back: {back_matches_original})</p>"
        f"<div class='grid'>{''.join(html_items)}</div></body></html>",
        encoding="utf-8",
    )

    print(
        json.dumps(
            {
                "frontCards": len(front_placements),
                "uniqueFrontArtworks": len(seen_hashes),
                "backsVerified": back_count,
                "uniqueBacks": len(back_hashes),
                "backMatchesOriginal": back_matches_original,
                "manifest": str(MANIFEST_PATH),
                "contactPng": str(CONTACT_PNG),
                "contactHtml": str(CONTACT_HTML),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    pdf = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PDF
    extract_all(pdf)
