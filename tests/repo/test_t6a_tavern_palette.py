"""Tech Pack T6A: tavern palette tokens, pixel display layer, hidden scrollbars and a slim title bar."""

from __future__ import annotations

import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
STYLES = REPO_ROOT / "frontend" / "src" / "styles"
TOKENS = (STYLES / "tokens.css").read_text(encoding="utf-8")
GLOBAL = (STYLES / "global.css").read_text(encoding="utf-8")


def _token(name: str) -> str:
    match = re.search(rf"--{name}:\s*([^;]+);", TOKENS)
    assert match, name
    return match.group(1).strip().lower()


def test_tokens_carry_the_banner_palette() -> None:
    expected = {
        "pts-canvas": "#f2e2c9",
        "pts-page-deep": "#e8d4b4",
        "pts-surface": "#f7ebd7",
        "pts-ivory": "#fbf1df",
        "pts-inset": "#efe0c6",
        "pts-line": "rgba(103, 45, 27, 0.14)",
        "pts-line-strong": "rgba(103, 45, 27, 0.26)",
        "pts-oak-bar-top": "#5c2f1f",
        "pts-oak-bar-bottom": "#4a2518",
        "pts-radius-panel": "24px",
        "pts-radius-card": "18px",
        "pts-radius-control": "12px",
        "pts-wood": "#b85d32",
        "pts-wood-deep": "#7a3920",
        "pts-honey": "#dba858",
        "pts-ink": "#341a10",
        "pts-ink-soft": "#754e35",
        "pts-sage": "#4d8538",
        "pts-highlight": "#fdecc8",
        "pts-blue-paper": "#f7ebd7",
        "pts-blue-cyan": "#efe0c6",
        "pts-blue": "#3a6e8c",
        "pts-titlebar-height": "48px",
        "pts-font-display": "var(--pts-font-pixel)",
    }
    for name, value in expected.items():
        assert _token(name) == value, name
    assert _token("pts-font-pixel").startswith('"pts pixel"')
    assert "microsoft yahei ui" in _token("pts-font-body")
    # The cold industrial blue and the pale T5A parchment are gone.
    for stale in ("#eef4f9", "#f6eedb", "#fffdf7", "#ae7b4e"):
        assert stale not in TOKENS.lower(), stale
        assert stale not in GLOBAL.lower(), stale


def test_no_heavy_yahei_weights_remain() -> None:
    assert not re.search(r"font-weight:\s*(700|800|900|bold)\b", GLOBAL)


def test_scrollbars_are_hidden_but_body_keeps_visible_overflow() -> None:
    assert "scrollbar-width: none;" in GLOBAL
    assert re.search(r"\*::-webkit-scrollbar\s*\{\s*display: none;", GLOBAL)
    for block in re.findall(r"(?:^|\n)\s*body\s*\{([^}]*)\}", GLOBAL):
        assert "overflow-x: hidden" not in block
        assert "overflow: hidden" not in block


def test_titlebar_is_walnut_and_free_of_the_provider_dots() -> None:
    assert "linear-gradient(180deg, var(--pts-oak-bar-top) 0%, var(--pts-oak-bar-bottom) 100%)" in GLOBAL
    assert "provider-dot" not in GLOBAL
    titlebar = (REPO_ROOT / "frontend" / "src" / "app" / "layout" / "DesktopTitlebar.tsx").read_text(
        encoding="utf-8"
    )
    assert "ProviderDots" not in titlebar
    assert "/api/v1/settings/provider" not in titlebar


def test_display_layer_locks_the_pixel_font_at_one_weight() -> None:
    layer = GLOBAL[GLOBAL.index("The game display layer speaks pixel") :]
    block = layer[: layer.index("}")]
    for selector in (".app-brand", ".app-nav-links a", ".btn", "h1", ".blueprint-step-tab", ".game-tooltip"):
        assert f"\n{selector},\n" in block or f"\n{selector} {{" in block, selector
    assert "font-family: var(--pts-font-pixel) !important;" in block
    assert "font-weight: 400 !important;" in block
    assert "font-synthesis: none;" in block
