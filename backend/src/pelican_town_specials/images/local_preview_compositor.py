"""Offline, deterministic Blueprint 2.0 preview card (0 token, no provider calls).

The preview is the user's cover photo with a Stardew-style parchment stat card
in the top-right corner carrying the user's 16x16 pixel icon. Output depends
only on the inputs and the fonts available on this machine.
"""

from __future__ import annotations

import io
import os
import sys
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps, UnidentifiedImageError

from pelican_town_specials.domain.common import Language
from pelican_town_specials.domain.dish import GameplaySpec, PresentationSpec
from pelican_town_specials.domain.errors import AppError

ICON_SIZE = 16
PREVIEW_WIDTH = 960
PREVIEW_HEIGHT = 720
_MAX_ICON_BYTES = 64 * 1024
_MAX_COVER_PIXELS = 40_000_000

_PARCHMENT = (246, 238, 219, 255)  # #F6EEDB
_HEADER = (246, 199, 106, 255)  # #F6C76A
_INNER_BORDER = (140, 88, 50, 255)  # #8C5832
_OUTER_BORDER = (59, 35, 19, 255)  # #3B2313
_TEXT = (59, 35, 19, 255)
_MUTED_TEXT = (110, 66, 38, 255)
_ENERGY = (86, 136, 59, 255)
_HEALTH = (201, 59, 43, 255)
_GOLD = (174, 123, 78, 255)
_SHADOW = (24, 14, 8, 110)

_CARD_WIDTH = 344
_CARD_MARGIN = 28
_BORDER = 4
_PADDING = 16
_ICON_SCALE = 4

_FONT_CANDIDATES: tuple[str, ...] = (
    "msyh.ttc",
    "msyhbd.ttc",
    "simhei.ttf",
    "simsun.ttc",
    "/System/Library/Fonts/PingFang.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
)

_BUFF_LABELS: dict[str, tuple[str, str]] = {
    "farming_level": ("耕种", "Farming"),
    "fishing_level": ("钓鱼", "Fishing"),
    "mining_level": ("采矿", "Mining"),
    "foraging_level": ("觅食", "Foraging"),
    "combat_level": ("战斗", "Combat"),
    "luck_level": ("运气", "Luck"),
    "attack": ("攻击", "Attack"),
    "defense": ("防御", "Defense"),
    "immunity": ("免疫", "Immunity"),
    "magnetic_radius": ("磁力", "Magnetism"),
    "max_stamina": ("最大能量", "Max Energy"),
    "speed": ("速度", "Speed"),
}


@dataclass(frozen=True, slots=True)
class _Labels:
    energy: str
    health: str
    sell: str
    minutes: str
    drink: str
    dish: str
    no_buff: str


_ZH = _Labels("能量", "生命", "售价", "分钟", "饮品", "料理", "无增益效果")
_EN = _Labels("Energy", "Health", "Sells for", "min", "Drink", "Dish", "No buff")


def validate_exact_icon_16(png_bytes: bytes) -> bytes:
    """Validate a user-drawn icon and return it re-encoded as a clean RGBA PNG.

    The icon must be a PNG, exactly 16x16, and contain at least one pixel that
    is not fully transparent. Anything else raises ``PTS_PIXEL_ICON_INVALID``.
    """

    if not png_bytes or len(png_bytes) > _MAX_ICON_BYTES:
        raise _icon_invalid("icon must be a non-empty PNG of at most 64 KiB")
    try:
        with Image.open(io.BytesIO(png_bytes)) as image:
            if image.format != "PNG":
                raise _icon_invalid("icon must be a PNG image")
            if image.size != (ICON_SIZE, ICON_SIZE):
                raise _icon_invalid("icon must be exactly 16x16 pixels")
            rgba = image.convert("RGBA")
    except AppError:
        raise
    except (OSError, UnidentifiedImageError, ValueError) as exc:
        raise _icon_invalid("icon is not a readable PNG image") from exc
    alpha_min, alpha_max = rgba.getchannel("A").getextrema()
    del alpha_min
    if alpha_max == 0:
        raise _icon_invalid("icon must contain at least one visible pixel")
    return _encode_png(rgba)


def compose_local_blueprint_preview(
    cover_bytes: bytes,
    icon_16_bytes: bytes,
    presentation: PresentationSpec,
    gameplay: GameplaySpec,
    language: Language,
) -> bytes:
    """Compose the 960x720 parchment preview card as PNG bytes."""

    labels = _ZH if language is Language.ZH_CN else _EN
    canvas = _cover_canvas(cover_bytes)
    icon = Image.open(io.BytesIO(validate_exact_icon_16(icon_16_bytes))).convert("RGBA")
    card = _stat_card(icon, presentation, gameplay, language, labels)

    card_x = PREVIEW_WIDTH - card.width - _CARD_MARGIN
    card_y = _CARD_MARGIN
    shadow = Image.new("RGBA", card.size, _SHADOW)
    canvas.alpha_composite(shadow, (card_x + 6, card_y + 6))
    canvas.alpha_composite(card, (card_x, card_y))
    return _encode_png(canvas.convert("RGB"))


def _cover_canvas(cover_bytes: bytes) -> Image.Image:
    try:
        with Image.open(io.BytesIO(cover_bytes)) as source:
            if source.width * source.height > _MAX_COVER_PIXELS:
                raise _cover_invalid()
            oriented = ImageOps.exif_transpose(source)
            rgb = oriented.convert("RGB")
    except AppError:
        raise
    except (OSError, UnidentifiedImageError, ValueError) as exc:
        raise _cover_invalid() from exc
    fitted = ImageOps.fit(
        rgb,
        (PREVIEW_WIDTH, PREVIEW_HEIGHT),
        method=Image.Resampling.LANCZOS,
        centering=(0.5, 0.5),
    )
    return fitted.convert("RGBA")


def _stat_card(
    icon: Image.Image,
    presentation: PresentationSpec,
    gameplay: GameplaySpec,
    language: Language,
    labels: _Labels,
) -> Image.Image:
    title_font = _font(26, bold=True)
    body_font = _font(17)
    small_font = _font(15)
    inner_width = _CARD_WIDTH - 2 * (_BORDER * 2 + _PADDING)
    icon_px = ICON_SIZE * _ICON_SCALE
    title_width = inner_width - icon_px - 12

    title_lines = _wrap(presentation.display_name, title_font, title_width, max_lines=2)
    kind = labels.drink if gameplay.is_drink else labels.dish
    category = presentation.category_label
    category_text = category if category.strip().lower() == kind.lower() else f"{category} · {kind}"
    category_line = _truncate(category_text, small_font, title_width)
    description_lines = _wrap(presentation.description, small_font, inner_width, max_lines=3)
    recovery = gameplay.recovery
    stat_rows: list[tuple[str, tuple[int, int, int, int]]] = [
        (f"{labels.energy} +{recovery.energy_restore}", _ENERGY),
        (f"{labels.health} +{recovery.health_restore}", _HEALTH),
    ]
    buff_lines = [
        _truncate(line, body_font, inner_width) for line in _buff_lines(gameplay, language, labels)
    ]
    price_line = f"{labels.sell} {gameplay.sell_price}G"

    title_h = _line_height(title_font)
    body_h = _line_height(body_font)
    small_h = _line_height(small_font)
    header_text_h = len(title_lines) * title_h + 6 + small_h
    header_h = max(icon_px, header_text_h) + 2 * _PADDING
    body_h_total = (
        len(description_lines) * small_h
        + 12
        + len(stat_rows) * body_h
        + 8
        + len(buff_lines) * body_h
        + 12
        + body_h
    )
    total_h = 2 * _BORDER * 2 + header_h + _PADDING + body_h_total + _PADDING

    card = Image.new("RGBA", (_CARD_WIDTH, total_h), _OUTER_BORDER)
    draw = ImageDraw.Draw(card)
    draw.rectangle(
        (_BORDER, _BORDER, _CARD_WIDTH - _BORDER - 1, total_h - _BORDER - 1),
        fill=_INNER_BORDER,
    )
    inset = _BORDER * 2
    draw.rectangle((inset, inset, _CARD_WIDTH - inset - 1, total_h - inset - 1), fill=_PARCHMENT)
    draw.rectangle(
        (inset, inset, _CARD_WIDTH - inset - 1, inset + header_h - 1),
        fill=_HEADER,
    )
    draw.line(
        (inset, inset + header_h, _CARD_WIDTH - inset - 1, inset + header_h),
        fill=_INNER_BORDER,
        width=2,
    )

    left = inset + _PADDING
    top = inset + _PADDING
    scaled_icon = icon.resize((icon_px, icon_px), Image.Resampling.NEAREST)
    card.alpha_composite(scaled_icon, (left, top + (header_h - 2 * _PADDING - icon_px) // 2))

    text_left = left + icon_px + 12
    y = top
    for line in title_lines:
        draw.text((text_left, y), line, font=title_font, fill=_TEXT)
        y += title_h
    y += 6
    draw.text((text_left, y), category_line, font=small_font, fill=_MUTED_TEXT)

    y = inset + header_h + _PADDING
    for line in description_lines:
        draw.text((left, y), line, font=small_font, fill=_MUTED_TEXT)
        y += small_h
    y += 12
    for text, color in stat_rows:
        draw.rectangle((left, y + body_h // 2 - 4, left + 7, y + body_h // 2 + 3), fill=color)
        draw.text((left + 14, y), text, font=body_font, fill=_TEXT)
        y += body_h
    y += 8
    for line in buff_lines:
        draw.text((left, y), line, font=body_font, fill=_TEXT)
        y += body_h
    y += 12
    draw.text((left, y), price_line, font=body_font, fill=_GOLD)
    return card


def _buff_lines(gameplay: GameplaySpec, language: Language, labels: _Labels) -> list[str]:
    buff = gameplay.buff
    if buff is None:
        return [labels.no_buff]
    index = 0 if language is Language.ZH_CN else 1
    parts = []
    for field_name, names in _BUFF_LABELS.items():
        value = getattr(buff.attributes, field_name)
        if value:
            parts.append(f"{names[index]} {value:+d}")
    duration = f"{buff.duration_minutes} {labels.minutes}"
    if not parts:
        return [duration]
    lines = [" · ".join(parts[i : i + 2]) for i in range(0, len(parts), 2)]
    lines[-1] = f"{lines[-1]} · {duration}"
    return lines[:3]


FontLike = ImageFont.FreeTypeFont | ImageFont.ImageFont
_NO_LINE_START = frozenset("。，、！？；：）」』】》〉…—,.!?;:)")


@lru_cache(maxsize=16)
def _font(size: int, *, bold: bool = False) -> FontLike:
    for candidate in _font_paths(bold=bold):
        try:
            return ImageFont.truetype(str(candidate), size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def _font_paths(*, bold: bool = False) -> Iterable[Path]:
    fonts_dir = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
    candidates = _FONT_CANDIDATES
    if bold:
        candidates = ("msyhbd.ttc", *candidates)
    for candidate in candidates:
        path = Path(candidate)
        if not path.is_absolute():
            if sys.platform != "win32":
                continue
            path = fonts_dir / candidate
        if path.is_file():
            yield path


def _line_height(font: FontLike) -> int:
    left, top, right, bottom = font.getbbox("国Ag")
    del left, right
    return int(bottom - top) + 6


def _text_width(text: str, font: FontLike) -> float:
    return float(font.getlength(text))


def _truncate(text: str, font: FontLike, width: int) -> str:
    if _text_width(text, font) <= width:
        return text
    ellipsis = "…"
    trimmed = text
    while trimmed and _text_width(trimmed + ellipsis, font) > width:
        trimmed = trimmed[:-1]
    return trimmed.rstrip() + ellipsis


def _wrap(text: str, font: FontLike, width: int, *, max_lines: int) -> list[str]:
    """Greedy character wrap that works for CJK (no spaces) and Latin text."""

    words = _tokens(" ".join(text.split()))
    lines: list[str] = []
    current = ""
    for token in words:
        candidate = current + token
        # Kinsoku: closing punctuation never starts a line; it may overhang slightly.
        fits = _text_width(candidate, font) <= width or token in _NO_LINE_START
        if not current or fits:
            current = candidate
            continue
        lines.append(current.rstrip())
        current = token.lstrip()
        if len(lines) == max_lines:
            break
    if len(lines) < max_lines and current:
        lines.append(current.rstrip())
    consumed = sum(len(line) for line in lines)
    if lines and consumed < len(text.replace(" ", "")) - 1:
        lines[-1] = _truncate(lines[-1] + "…", font, width)
    return [_fit_line(line, font, width) for line in lines[:max_lines]] or [""]


def _fit_line(line: str, font: FontLike, width: int) -> str:
    """Truncate an overlong line, but keep a single overhanging closing mark."""
    if line[-1:] in _NO_LINE_START and _text_width(line[:-1], font) <= width:
        return line
    return _truncate(line, font, width)


def _tokens(text: str) -> Sequence[str]:
    """Split into Latin words (with trailing space) and single CJK characters."""

    tokens: list[str] = []
    word = ""
    for char in text:
        if char == " ":
            tokens.append(word + " ")
            word = ""
        elif ord(char) > 0x2E7F:
            if word:
                tokens.append(word)
                word = ""
            tokens.append(char)
        else:
            word += char
    if word:
        tokens.append(word)
    return tokens


def _encode_png(image: Image.Image) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def _icon_invalid(reason: str) -> AppError:
    return AppError(
        code="PTS_PIXEL_ICON_INVALID",
        message="像素图标无效：需要 16×16 且至少有一个可见像素的 PNG。",
        http_status=422,
        details={"reason": reason},
        retryable=False,
    )


def _cover_invalid() -> AppError:
    return AppError(
        code="PTS_ASSET_UNAVAILABLE",
        message="封面图片不可用，请重新上传后再试。",
        http_status=422,
        details={},
        retryable=False,
    )
