from datetime import datetime
import hashlib
import json
from pathlib import Path
from urllib.parse import quote


ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
ASSETS = ROOT / "assets"
MOBILE_ICONS = ASSETS / "mobile"
OUTPUT = ROOT / "index_mobile.html"

CSS_TAG = '<link rel="stylesheet" href="./styles.css">'
JS_TAG = '<script type="module" src="./app.js"></script>'


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def escape_script_body(value: str) -> str:
    return value.replace("</script", "<\\/script")


def compact_json(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def build_icon_registry() -> dict:
    """Map each mastery key to its image URLs.

    Uses the pre-rendered WebP icons from build_mobile_icons.py (about 5-20 KB
    each instead of 20-720 KB of SVG path data). Falls back to the SVG for any
    icon whose render is missing or was made from an older version of the SVG.
    """
    if not ASSETS.is_dir():
        raise FileNotFoundError(f"Assets directory not found: {ASSETS}")

    manifest_path = MOBILE_ICONS / "manifest.json"
    manifest = json.loads(read_text(manifest_path)) if manifest_path.exists() else {"sizes": [], "icons": {}}
    sizes = manifest.get("sizes", [])

    registry, stale = {}, []
    # Sorted so that duplicate keys resolve to the same file as the other builds.
    for svg_path in sorted(ASSETS.glob("*.svg")):
        key = svg_path.stem.replace(" ", "_")
        digest = hashlib.sha256(svg_path.read_bytes()).hexdigest()
        rendered = manifest["icons"].get(key, {})
        renders = [MOBILE_ICONS / f"{key}-{size}.webp" for size in sizes]

        if sizes and rendered.get("sha256") == digest and all(p.exists() for p in renders):
            version = digest[:10]
            urls = [f"./assets/mobile/{quote(p.name)}?v={version}" for p in renders]
            registry[key] = {
                "src": urls[0],
                "srcset": ", ".join(f"{url} {size}w" for url, size in zip(urls, sizes)),
            }
        else:
            registry[key] = {"src": f"./assets/{quote(svg_path.name)}"}
            stale.append(svg_path.name)

    if not registry:
        raise ValueError(f"No SVG assets found in {ASSETS}")

    # Only the winning file per key matters (e.g. two files map to trading_paint_skill).
    stale = [name for name in stale if "srcset" not in registry[Path(name).stem.replace(" ", "_")]]
    if stale:
        print(
            f"Warning: {len(stale)} icon(s) have no up-to-date WebP render and fall back to SVG "
            f"(run build_mobile_icons.py): {', '.join(stale)}"
        )
    return registry


def main() -> None:
    html = read_text(SRC / "index.html")
    css = read_text(SRC / "styles.css")
    mobile_css = read_text(SRC / "mobile.css")
    js = read_text(SRC / "app.js")
    data = json.loads(read_text(SRC / "mastery_all.json"))

    # Load i18n data
    i18n_data = {}
    for i18n_file in sorted(SRC.glob("i18n_*.json")):
        lang = i18n_file.stem.split("_")[1]
        i18n_data[lang] = json.loads(read_text(i18n_file))

    icons = build_icon_registry()
    raster_count = sum(1 for icon in icons.values() if "srcset" in icon)
    print(f"Icon registry: {raster_count}/{len(icons)} icons use pre-rendered WebP.")

    if CSS_TAG not in html:
        raise ValueError(f"Could not find stylesheet tag in {SRC / 'index.html'}")

    if JS_TAG not in html:
        raise ValueError(f"Could not find script tag in {SRC / 'index.html'}")

    inline_css = (
        f"<style>\n{css.rstrip()}\n</style>\n"
        f"  <style id=\"mobile-performance-overrides\">\n{mobile_css.rstrip()}\n</style>"
    )
    # Everything the app needs is inlined: no extra round trips on mobile networks.
    inline_globals = (
        "<script>\n"
        "window.__MOBILE_BUILD__ = true;\n"
        f"window.__MASTERY_ICONS__ = {escape_script_body(compact_json(icons))};\n"
        f"window.__MASTERY_DATA__ = {escape_script_body(compact_json(data))};\n"
        f"window.__I18N_DATA__ = {escape_script_body(compact_json(i18n_data))};\n"
        "</script>"
    )
    inline_js = f"<script type=\"module\">\n{escape_script_body(js.rstrip())}\n</script>"

    html = html.replace(CSS_TAG, inline_css, 1)
    html = html.replace(JS_TAG, f"{inline_globals}\n  {inline_js}", 1)

    # Replace last update timestamp
    last_update = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    html = html.replace("{{LAST_UPDATE}}", last_update)

    OUTPUT.write_text(html, encoding="utf-8")
    print(f"Wrote {OUTPUT} (size: {OUTPUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
