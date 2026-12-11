"""
Exploding Kittens Original Edition (56 cards) PDF Asset Extractor.
Extracts native embedded card images directly from the PDF (lossless quality),
classifies them into apps/web/public/assets/cards/..., generates asset-manifest.json,
a visual contact sheet (PNG + HTML), and an extraction verification summary.
"""

from __future__ import annotations

import hashlib
import io
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw
import pymupdf

DEFAULT_PDF = Path(r"e:\code meo no\exploding-kittens-v1.2-es-ktv.pdf")
REPO_ROOT = Path(__file__).resolve().parents[2]
PUBLIC_DIR = REPO_ROOT / "apps" / "web" / "public"
OUT_CARDS = PUBLIC_DIR / "assets" / "cards"
OUT_UI = PUBLIC_DIR / "assets" / "ui"
OUT_ICONS = PUBLIC_DIR / "assets" / "icons"
MANIFEST_PATH = PUBLIC_DIR / "asset-manifest.json"
CONTACT_HTML = Path(__file__).resolve().parent / "contact-sheet.html"
CONTACT_PNG = Path(__file__).resolve().parent / "contact-sheet.png"

# Exact row-major card sequence verified in docs/phase1-report.md §1.2 (56 front cards).
# Each tuple: (cardType, folder, file_prefix)
CARD_SEQUENCE: list[tuple[str, str, str]] = [
    # Page 1 (9): 4 Exploding Kittens + 5 Defuse
    *[("exploding_kitten", "exploding-kitten", "exploding-kitten")] * 4,
    *[("defuse", "defuse", "defuse")] * 5,
    # Page 3 (9): 1 Defuse + 5 Nope + 3 See the Future
    ("defuse", "defuse", "defuse"),
    *[("nope", "nope", "nope")] * 5,
    *[("see_the_future", "see-the-future", "see-the-future")] * 3,
    # Page 5 (9): 2 See the Future + 4 Skip + 3 Attack
    *[("see_the_future", "see-the-future", "see-the-future")] * 2,
    *[("skip", "skip", "skip")] * 4,
    *[("attack", "attack", "attack")] * 3,
    # Page 7 (9): 1 Attack + 4 Shuffle + 4 Favor
    ("attack", "attack", "attack"),
    *[("shuffle", "shuffle", "shuffle")] * 4,
    *[("favor", "favor", "favor")] * 4,
    # Page 9 (9): 4 Hairy Potato Cat + 4 Rainbow-Ralphing Cat + 1 Tacocat
    *[("cat_hairy_potato_cat", "cats", "cat-card-hairy-potato-cat")] * 4,
    *[("cat_rainbow_ralphing_cat", "cats", "cat-card-rainbow-ralphing-cat")] * 4,
    ("cat_tacocat", "cats", "cat-card-tacocat"),
    # Page 11 (9): 3 Tacocat + 4 Cattermelon + 2 Beard Cat
    *[("cat_tacocat", "cats", "cat-card-tacocat")] * 3,
    *[("cat_cattermelon", "cats", "cat-card-cattermelon")] * 4,
    *[("cat_beard_cat", "cats", "cat-card-beard-cat")] * 2,
    # Page 13 (2): 2 Beard Cat
    *[("cat_beard_cat", "cats", "cat-card-beard-cat")] * 2,
]

CARD_W, CARD_H = 685, 1028


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def extract_all(pdf_path: Path) -> None:
    if not pdf_path.exists():
        raise FileNotFoundError(f"PDF not found: {pdf_path}")

    for d in [OUT_CARDS, OUT_UI, OUT_ICONS]:
        d.mkdir(parents=True, exist_ok=True)

    doc = pymupdf.open(pdf_path)
    if len(doc) != 14:
        raise ValueError(f"Expected 14-page full PDF, got {len(doc)} pages")

    # 1. Collect all 56 front card placements across odd pages (1, 3, 5, 7, 9, 11, 13)
    front_placements: list[tuple[int, dict]] = []
    for pno in range(1, 14, 2):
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

    # 2. Extract front cards
    counters: dict[str, int] = {}
    seen_hashes: dict[str, str] = {}
    assets: list[dict] = []
    thumbs: list[tuple[str, Image.Image]] = []

    for (pno, info), (card_type, folder, prefix) in zip(front_placements, CARD_SEQUENCE):
        counters[prefix] = counters.get(prefix, 0) + 1
        idx = counters[prefix]
        filename = f"{prefix}-{idx:02d}.png"
        asset_id = f"{prefix}-{idx:02d}"
        dest_dir = OUT_CARDS / folder
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest_path = dest_dir / filename

        raw = doc.extract_image(info["xref"])
        img = Image.open(io.BytesIO(raw["image"])).convert("RGB")
        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        png_bytes = buf.getvalue()
        dest_path.write_bytes(png_bytes)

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
                "path": f"/assets/cards/{folder}/{filename}",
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

    # 3. Verify all card backs across even pages (2, 4, 6, 8, 10, 12, 14) and save 1 canonical back
    back_hashes: set[str] = set()
    back_count = 0
    first_back: tuple[int, dict, Image.Image, bytes] | None = None
    for pno in range(2, 15, 2):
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
            png_bytes = buf.getvalue()
            h = sha256_bytes(png_bytes)
            back_hashes.add(h)
            if first_back is None:
                first_back = (pno, info, img, png_bytes)

    assert first_back is not None
    bpno, binfo, bimg, bbytes = first_back
    backs_dir = OUT_CARDS / "backs"
    backs_dir.mkdir(parents=True, exist_ok=True)
    (backs_dir / "card-back-01.png").write_bytes(bbytes)
    bbbox = [round(v, 2) for v in binfo["bbox"]]
    assets.append(
        {
            "assetId": "card-back-01",
            "cardType": "card_back",
            "category": "backs",
            "filename": "card-back-01.png",
            "path": "/assets/cards/backs/card-back-01.png",
            "sourcePdfPage": bpno,
            "cropCoordinates": {"x0": bbbox[0], "y0": bbbox[1], "x1": bbbox[2], "y1": bbbox[3]},
            "width": bimg.width,
            "height": bimg.height,
            "format": "png",
            "sha256": sha256_bytes(bbytes),
            "duplicateOf": None,
            "extractionStatus": "extracted",
        }
    )
    thumbs.append(("card-back-01", bimg))

    # 4. Extract logo on Page 1 (791x120)
    logo_saved = False
    for info in doc[0].get_image_info(xrefs=True):
        if info["width"] == 791 and info["height"] == 120:
            raw = doc.extract_image(info["xref"])
            limg = Image.open(io.BytesIO(raw["image"]))
            lpath = OUT_UI / "logo-exploding-kittens.png"
            limg.save(lpath, format="PNG", optimize=True)
            logo_saved = True
            break

    # 5. Write asset-manifest.json
    manifest = {
        "schemaVersion": "1.0.0",
        "edition": "original",
        "sourcePdf": pdf_path.name,
        "extractionMethod": "native-embedded-image",
        "totalFrontCards": len(front_placements),
        "uniqueFrontArtworks": len(seen_hashes),
        "totalBackInstancesVerified": back_count,
        "uniqueBackArtworks": len(back_hashes),
        "logoExtracted": logo_saved,
        "cardBack": "/assets/cards/backs/card-back-01.png",
        "assets": assets,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # 6. Build contact sheet PNG (8 columns) + HTML
    cols = 8
    tw, th = 160, 240
    pad, label_h = 10, 24
    rows = (len(thumbs) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (tw + pad) + pad, rows * (th + label_h + pad) + pad), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    for idx, (label, img) in enumerate(thumbs):
        r, c = divmod(idx, cols)
        x = pad + c * (tw + pad)
        y = pad + r * (th + label_h + pad)
        sheet.paste(img.resize((tw, th), Image.Resampling.LANCZOS), (x, y))
        draw.text((x + 2, y + th + 4), label[:24], fill=(248, 250, 252))
    sheet.save(CONTACT_PNG, format="PNG", optimize=True)

    html_items = []
    for a in assets:
        rel = f"../../apps/web/public{a['path']}"
        dup_badge = f" (dup of {a['duplicateOf']})" if a["duplicateOf"] else ""
        html_items.append(
            f'<figure><img src="{rel}" alt="{a["assetId"]}" loading="lazy">'
            f'<figcaption><strong>{a["assetId"]}</strong><br>p.{a["sourcePdfPage"]} · {a["width"]}×{a["height"]}{dup_badge}</figcaption></figure>'
        )
    CONTACT_HTML.write_text(
        "<!doctype html><html lang='vi'><head><meta charset='utf-8'><title>EK Contact Sheet</title>"
        "<style>body{background:#0f172a;color:#f8fafc;font-family:system-ui;margin:20px}"
        ".grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:14px}"
        "figure{margin:0;background:#192134;padding:8px;border-radius:10px;text-align:center}"
        "img{width:100%;border-radius:8px;display:block}figcaption{font-size:12px;margin-top:6px;color:#cbd5e1}</style>"
        f"</head><body><h1>Exploding Kittens — Contact Sheet ({len(assets)} assets)</h1>"
        f"<p>Front: {len(front_placements)} ({len(seen_hashes)} unique) · Backs verified: {back_count} ({len(back_hashes)} unique)</p>"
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
                "logoExtracted": logo_saved,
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
