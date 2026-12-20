"""Deterministic 16x16 RGBA game icon pipeline."""

from __future__ import annotations

import io

from PIL import Image

from pelican_town_specials.domain.errors import AppError

from .input_normalizer import normalize_upload

PNGBytes = bytes
ICON_SIZE = 16
_MAX_ICON_BYTES = 64 * 1024


def build_icon_16(source: bytes) -> PNGBytes:
    """Return a 16x16 RGBA PNG with the subject centered and transparent padding."""
    normalized = normalize_upload(source)
    try:
        with Image.open(io.BytesIO(normalized.data)) as image:
            rgba = image.convert("RGBA")
            alpha = rgba.getchannel("A")
            bbox = alpha.getbbox()
            if bbox is None:
                raise ValueError("source image is fully transparent")
            subject = rgba.crop(bbox)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("invalid icon source image") from exc

    subject.thumbnail((14, 14), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (ICON_SIZE, ICON_SIZE), (0, 0, 0, 0))
    offset_x = (ICON_SIZE - subject.width) // 2
    offset_y = (ICON_SIZE - subject.height) // 2
    canvas.paste(subject, (offset_x, offset_y), subject)

    output = io.BytesIO()
    canvas.save(output, format="PNG", optimize=False, compress_level=9)
    return output.getvalue()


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
    except (OSError, ValueError) as exc:
        raise _icon_invalid("icon is not a readable PNG image") from exc
    if rgba.getchannel("A").getbbox() is None:
        raise _icon_invalid("icon must contain at least one visible pixel")
    output = io.BytesIO()
    rgba.save(output, format="PNG")
    return output.getvalue()


def _icon_invalid(reason: str) -> AppError:
    return AppError(
        code="PTS_PIXEL_ICON_INVALID",
        message="像素图标无效：需要 16×16 且至少有一个可见像素的 PNG。",
        http_status=422,
        details={"reason": reason},
        retryable=False,
    )
