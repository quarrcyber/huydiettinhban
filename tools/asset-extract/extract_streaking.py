"""
Streaking Kittens Expansion (15 cards) PDF Asset Extractor.
Extracts native 4K embedded card images from the 2 Streaking Kittens PDFs, saves:
  - expansions/streaking/assets/cards/<category>/<filename>.png (685x1028 archival standard)
  - apps/web/public/assets/expansions/streaking/<category>/<filename>.webp (400x600 lightweight web)
Shares Original Edition's canonical card back (/assets/cards/backs/card-back-01.webp).
Generates expansions/streaking/assets/asset-manifest.json and contact-sheet-streaking.{png,html}.
"""

from __future__ import annotations

import hashlib
import io
import json
from pathlib import Path
from PIL import Image, ImageDraw
import pymupdf

PDF_PATHS = [
    Path(r"e:\code meo no\1_Streaking_Kittens_15_Cards_4K.pdf"),
    Path(r"e:\code meo no\3_Streaking_Kittens_15_Cards_4K.pdf"),
]
REPO_ROOT = Path(__file__).resolve().parents[2]
EXP_ASSETS_DIR = REPO_ROOT / "expansions" / "streaking" / "assets"
EXP_CARDS_DIR = EXP_ASSETS_DIR / "cards"
PUBLIC_EXP_DIR = REPO_ROOT / "apps" / "web" / "public" / "assets" / "expansions" / "streaking"
MANIFEST_PATH = EXP_ASSETS_DIR / "asset-manifest.json"
CONTACT_HTML = Path(__file__).resolve().parent / "contact-sheet-streaking.html"
CONTACT_PNG = Path(__file__).resolve().parent / "contact-sheet-streaking.png"

# Exact row-major card sequence visually verified across both PDFs (9 + 6 = 15 cards).
CARD_SEQUENCE: list[tuple[str, str, str]] = [
    # 1_Streaking_Kittens_15_Cards_4K.pdf (9 cards)
    ("streaking_kitten", "streaking-kitten", "streaking-kitten"),
    ("exploding_kitten", "exploding-kitten", "exploding-kitten"),
    ("catomic_bomb", "catomic-bomb", "catomic-bomb"),
    ("curse_of_the_cat_butt", "curse-of-the-cat-butt", "curse-of-the-cat-butt"),
    ("curse_of_the_cat_butt", "curse-of-the-cat-butt", "curse-of-the-cat-butt"),
    ("mark", "mark", "mark"),
    ("mark", "mark", "mark"),
    ("mark", "mark", "mark"),
    ("see_the_future_5x", "see-the-future-5x", "see-the-future-5x"),
    # 3_Streaking_Kittens_15_Cards_4K.pdf (6 cards)
    ("alter_the_future_5x", "alter-the-future-5x", "alter-the-future-5x"),
    ("super_skip", "super-skip", "super-skip"),
    ("swap_top_and_bottom", "swap-top-and-bottom", "swap-top-and-bottom"),
    ("swap_top_and_bottom", "swap-top-and-bottom", "swap-top-and-bottom"),
    ("swap_top_and_bottom", "swap-top-and-bottom", "swap-top-and-bottom"),
    ("garbage_collection", "garbage-collection", "garbage-collection"),
]

ARCHIVAL_SIZE = (685, 1028)
WEB_SIZE = (400, 600)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def extract_all() -> None:
    EXP_CARDS_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_EXP_DIR.mkdir(parents=True, exist_ok=True)

    placements: list[tuple[str, int, pymupdf.Document, dict]] = []
    docs: list[pymupdf.Document] = []
    for pdf_path in PDF_PATHS:
        if not pdf_path.exists():
            raise FileNotFoundError(f"PDF not found: {pdf_path}")
        doc = pymupdf.open(pdf_path)
        docs.append(doc)
        page = doc[0]
        imgs = sorted(
            page.get_image_info(xrefs=True),
            key=lambda x: (round(x["bbox"][1], 1), round(x["bbox"][0], 1)),
        )
        for info in imgs:
            placements.append((pdf_path.name, 1, doc, info))

    if len(placements) != len(CARD_SEQUENCE):
        raise RuntimeError(f"Expected {len(CARD_SEQUENCE)} cards, found {len(placements)}")

    counters: dict[str, int] = {}
    assets: list[dict] = []
    thumbs: list[tuple[str, Image.Image]] = []
    total_webp_bytes = 0

    for (pdf_name, pno, doc, info), (card_type, folder, prefix) in zip(placements, CARD_SEQUENCE):
        counters[prefix] = counters.get(prefix, 0) + 1
        idx = counters[prefix]
        asset_id = f"{prefix}-{idx:02d}"
        png_name = f"{asset_id}.png"
        webp_name = f"{asset_id}.webp"

        raw = doc.extract_image(info["xref"])
        src_img = Image.open(io.BytesIO(raw["image"])).convert("RGB")

        # Archival PNG (685x1028) matching Original & Imploding card dimensions
        archival = src_img.resize(ARCHIVAL_SIZE, Image.Resampling.LANCZOS)
        pbuf = io.BytesIO()
        archival.save(pbuf, format="PNG", optimize=True)
        png_bytes = pbuf.getvalue()
        exp_dir = EXP_CARDS_DIR / folder
        exp_dir.mkdir(parents=True, exist_ok=True)
        (exp_dir / png_name).write_bytes(png_bytes)

        # Lightweight WebP (400x600) for fast browser runtime
        web_img = src_img.resize(WEB_SIZE, Image.Resampling.LANCZOS)
        wbuf = io.BytesIO()
        web_img.save(wbuf, format="WEBP", quality=85, method=6)
        webp_bytes = wbuf.getvalue()
        total_webp_bytes += len(webp_bytes)
        pub_dir = PUBLIC_EXP_DIR / folder
        pub_dir.mkdir(parents=True, exist_ok=True)
        (pub_dir / webp_name).write_bytes(webp_bytes)

        bbox = [round(v, 2) for v in info["bbox"]]
        assets.append(
            {
                "assetId": asset_id,
                "cardType": card_type,
                "category": folder,
                "filename": webp_name,
                "path": f"/assets/expansions/streaking/{folder}/{webp_name}",
                "pluginPath": f"expansions/streaking/assets/cards/{folder}/{png_name}",
                "sourcePdf": pdf_name,
                "sourcePdfPage": pno,
                "sourceResolution": {"width": src_img.width, "height": src_img.height},
                "cropCoordinates": {"x0": bbox[0], "y0": bbox[1], "x1": bbox[2], "y1": bbox[3]},
                "width": web_img.width,
                "height": web_img.height,
                "format": "webp",
                "sha256": sha256_bytes(webp_bytes),
                "extractionStatus": "extracted",
            }
        )
        thumbs.append((asset_id, web_img))

    for d in docs:
        d.close()

    manifest = {
        "schemaVersion": "1.0.0",
        "edition": "streaking",
        "sourcePdfs": [p.name for p in PDF_PATHS],
        "extractionMethod": "native-embedded-4k-image",
        "totalFrontCards": len(assets),
        "cardBack": "/assets/cards/backs/card-back-01.webp",
        "assets": assets,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Contact sheet PNG (5 cols x 3 rows) + HTML
    cols = 5
    tw, th = 180, 270
    pad, lh = 12, 26
    rows = (len(thumbs) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (tw + pad) + pad, rows * (th + lh + pad) + pad), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    for i, (label, img) in enumerate(thumbs):
        r, c = divmod(i, cols)
        x = pad + c * (tw + pad)
        y = pad + r * (th + lh + pad)
        sheet.paste(img.resize((tw, th), Image.Resampling.LANCZOS), (x, y))
        draw.text((x + 2, y + th + 5), label[:26], fill=(248, 250, 252))
    sheet.save(CONTACT_PNG, format="PNG", optimize=True)

    html_items = [
        f'<figure><img src="../../apps/web/public{a["path"]}" alt="{a["assetId"]}" loading="lazy">'
        f'<figcaption><strong>{a["assetId"]}</strong><br>{a["width"]}×{a["height"]}</figcaption></figure>'
        for a in assets
    ]
    CONTACT_HTML.write_text(
        "<!doctype html><html lang='vi'><head><meta charset='utf-8'><title>Streaking Kittens Contact Sheet</title>"
        "<style>body{background:#0f172a;color:#f8fafc;font-family:system-ui;margin:20px}"
        ".grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:14px}"
        "figure{margin:0;background:#192134;padding:8px;border-radius:10px;text-align:center}"
        "img{width:100%;border-radius:8px;display:block}figcaption{font-size:12px;margin-top:6px;color:#cbd5e1}</style>"
        f"</head><body><h1>Streaking Kittens — Contact Sheet ({len(assets)} front cards)</h1>"
        f"<div class='grid'>{''.join(html_items)}</div></body></html>",
        encoding="utf-8",
    )

    # Remove temporary preview if present
    preview = Path(__file__).resolve().parent / "streaking-preview.png"
    if preview.exists():
        preview.unlink()

    print(
        json.dumps(
            {
                "frontCards": len(assets),
                "totalWebpKB": round(total_webp_bytes / 1024, 1),
                "manifest": str(MANIFEST_PATH),
                "contactPng": str(CONTACT_PNG),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    extract_all()
