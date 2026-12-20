"""Validation for a user's 16x16 Blueprint icon."""

from __future__ import annotations

import io

import pytest
from PIL import Image

from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.images.icon_pipeline import validate_exact_icon_16


def _png(image: Image.Image, format_name: str = "PNG") -> bytes:
    output = io.BytesIO()
    image.save(output, format=format_name)
    return output.getvalue()


def _icon() -> Image.Image:
    icon = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for x in range(3, 13):
        icon.putpixel((x, 8), (86, 136, 59, 255))
    return icon


def test_valid_icon_is_reencoded_as_rgba_png() -> None:
    palette_icon = _icon().convert("P")

    result = validate_exact_icon_16(_png(palette_icon))

    with Image.open(io.BytesIO(result)) as image:
        assert image.format == "PNG"
        assert image.size == (16, 16)
        assert image.mode == "RGBA"


@pytest.mark.parametrize(
    "payload",
    [
        b"",
        b"not an image",
        _png(Image.new("RGBA", (16, 16), (0, 0, 0, 0))),
        _png(Image.new("RGBA", (17, 16), (255, 0, 0, 255))),
        _png(Image.new("RGBA", (64, 64), (255, 0, 0, 255))),
        _png(Image.new("RGB", (16, 16), (255, 0, 0)), "JPEG"),
        b"\x89PNG" + b"0" * (64 * 1024),
    ],
    ids=["empty", "garbage", "transparent", "17x16", "64x64", "jpeg", "too-large"],
)
def test_invalid_icons_raise_pixel_icon_invalid(payload: bytes) -> None:
    with pytest.raises(AppError) as error:
        validate_exact_icon_16(payload)

    assert error.value.code == "PTS_PIXEL_ICON_INVALID"
    assert error.value.http_status == 422
