"""
Generate lightweight WebP variants for web runtime assets under apps/web/public/assets/.
- Card images (Original + Imploding): resized to 400x600 (2x Retina sharp for ~140x210px UI cards), WebP q=85.
- Lobby edition banners: max width 640px, WebP q=85.
- Table background: max width 1600px, WebP q=82.
Original PNG/JPG files are left untouched so contact sheets and archival manifests stay intact.
"""

from __future__ import annotations

from pathlib import Path
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
PUBLIC_ASSETS = REPO_ROOT / "apps" / "web" / "public" / "assets"


def save_webp(src: Path, dst: Path, max_size: tuple[int, int], quality: int) -> tuple[int, int]:
    orig_bytes = src.stat().st_size
    with Image.open(src) as img:
        rgb = img.convert("RGB")
        rgb.thumbnail(max_size, Image.Resampling.LANCZOS)
        rgb.save(dst, format="WEBP", quality=quality, method=6)
    return orig_bytes, dst.stat().st_size


def main() -> None:
    total_orig = 0
    total_webp = 0
    count = 0

    for folder in (PUBLIC_ASSETS / "cards", PUBLIC_ASSETS / "expansions"):
        if not folder.exists():
            continue
        for png in sorted(folder.rglob("*.png")):
            webp = png.with_suffix(".webp")
            o, w = save_webp(png, webp, (400, 600), quality=85)
            total_orig += o
            total_webp += w
            count += 1

    ui_targets = [
        ("edition-original.jpg", (640, 640), 85),
        ("edition-imploding.jpg", (640, 640), 85),
        ("table-bg.jpg", (1600, 1200), 82),
    ]
    for name, max_size, q in ui_targets:
        src = PUBLIC_ASSETS / "ui" / name
        if src.exists():
            o, w = save_webp(src, src.with_suffix(".webp"), max_size, quality=q)
            total_orig += o
            total_webp += w
            count += 1

    print(
        f"Converted {count} assets to WebP: "
        f"{total_orig / 1024 / 1024:.2f} MB -> {total_webp / 1024 / 1024:.2f} MB "
        f"({(1 - total_webp / max(1, total_orig)) * 100:.1f}% smaller)"
    )


if __name__ == "__main__":
    main()
