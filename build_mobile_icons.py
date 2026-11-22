"""Pre-render the mastery SVG icons to small WebP files for the mobile build.

The SVGs in assets/ are traced artwork (20 KB - 720 KB of path data each).
Phones have to download and rasterise every one of them just to draw a
~40 px thumbnail, which is the main cost of the mobile page. This script
renders each icon once at the sizes the mobile UI actually needs.

Run it whenever an SVG in assets/ is added or changed, then commit
assets/mobile/. build_mobile_file.py checks the manifest hashes and falls
back to the original SVG for any icon whose render is missing or stale.

Requirements (only for this script, not for the regular builds):
    pip install resvg-py pillow
"""

import hashlib
import io
import json
from pathlib import Path

from PIL import Image

try:
    import resvg_py
except ImportError as error:  # pragma: no cover - guidance for the user
    raise SystemExit("Missing dependency: pip install resvg-py pillow") from error


ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
OUTPUT_DIR = ASSETS / "mobile"
MANIFEST = OUTPUT_DIR / "manifest.json"

# 128 px covers the 8-column car mastery grid (~40 CSS px at 3x DPR),
# 256 px covers the 3-column perk picker (~90-110 CSS px at 2-3x DPR).
SIZES = (128, 256)
WEBP_QUALITY = 82


def asset_key(path: Path) -> str:
    # Must match the key scheme used by build_single_file.py and app.js.
    return path.stem.replace(" ", "_")


def render_square(svg_path: Path, size: int) -> Image.Image:
    """Render the SVG so its longest side is `size`, centred on a square canvas."""
    probe = Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_path=str(svg_path), width=size))))
    if probe.height > size:
        probe = Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_path=str(svg_path), height=size))))
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(probe, ((size - probe.width) // 2, (size - probe.height) // 2))
    return canvas


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    icons = {}
    total_svg = total_webp = 0

    # Sorted like the other builds so duplicate keys resolve to the same file.
    for svg_path in sorted(ASSETS.glob("*.svg")):
        key = asset_key(svg_path)
        digest = hashlib.sha256(svg_path.read_bytes()).hexdigest()
        total_svg += svg_path.stat().st_size

        for size in SIZES:
            out = OUTPUT_DIR / f"{key}-{size}.webp"
            render_square(svg_path, size).save(out, "WEBP", quality=WEBP_QUALITY, method=6)

        icons[key] = {"source": svg_path.name, "sha256": digest}

    for key in icons:
        total_webp += sum((OUTPUT_DIR / f"{key}-{size}.webp").stat().st_size for size in SIZES)

    MANIFEST.write_text(
        json.dumps({"sizes": list(SIZES), "icons": icons}, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    print(
        f"Rendered {len(icons)} icons at {SIZES} px: "
        f"{total_svg / 1024 / 1024:.1f} MB of SVG -> {total_webp / 1024:.0f} KB of WebP"
    )


if __name__ == "__main__":
    main()
