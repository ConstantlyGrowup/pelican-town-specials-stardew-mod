"""Tech Pack T5A: offline pixel font, license, app icon bundling and protected UI originals."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
FONT_DIR = REPO_ROOT / "frontend" / "src" / "assets" / "fonts"
FONT_FILE = FONT_DIR / "fusion-pixel-12px-proportional-zh_hans.woff2"
UI_DIR = REPO_ROOT / "frontend" / "public" / "assets" / "ui"


def test_pixel_font_ships_offline_with_its_ofl_license() -> None:
    data = FONT_FILE.read_bytes()
    assert data[:4] == b"wOF2", "the bundled pixel font must be a WOFF2 file"
    assert 100_000 < len(data) < 2_000_000
    license_text = (FONT_DIR / "OFL.txt").read_text(encoding="utf-8")
    assert "SIL OPEN FONT LICENSE Version 1.1" in license_text
    assert "fusion-pixel-font" in license_text
    # Fusion Pixel merges these upstream fonts; their licenses travel with it.
    for upstream in ("ark-pixel/OFL.txt", "cubic-11/OFL.txt", "galmuri/LICENSE.txt"):
        assert (FONT_DIR / "LICENSES" / upstream).is_file(), upstream


def test_tokens_declare_the_pixel_font_from_the_local_file() -> None:
    tokens = (REPO_ROOT / "frontend" / "src" / "styles" / "tokens.css").read_text(encoding="utf-8")
    assert 'font-family: "PTS Pixel"' in tokens
    assert "../assets/fonts/fusion-pixel-12px-proportional-zh_hans.woff2" in tokens
    assert "font-display: swap" in tokens
    assert "http" not in tokens.split("@font-face", 1)[1].split("}", 1)[0]


def test_protected_ui_originals_keep_their_recorded_hashes() -> None:
    provenance = json.loads((UI_DIR / "provenance.json").read_text(encoding="utf-8"))
    for asset in provenance["assets"]:
        digest = hashlib.sha256((UI_DIR / asset["file"]).read_bytes()).hexdigest().upper()
        assert digest == asset["sha256"], asset["file"]


def test_desktop_bundle_ships_the_window_icon() -> None:
    spec = (REPO_ROOT / "packaging" / "pyinstaller" / "PelicanTownSpecials.spec").read_text(
        encoding="utf-8"
    )
    assert '"packaging", "assets", "pelican-town-specials.ico"), "assets")' in spec
