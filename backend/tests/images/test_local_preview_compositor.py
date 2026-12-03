"""Tech Pack T3: offline Blueprint 2.0 icon validation and preview composition."""

from __future__ import annotations

import io
import sys

import pytest
from PIL import Image

from pelican_town_specials.domain.common import Language
from pelican_town_specials.domain.dish import (
    BuffAttributes,
    BuffSpec,
    GameIngredient,
    GameplaySpec,
    PresentationSpec,
    RecoverySpec,
)
from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.images import local_preview_compositor as compositor
from pelican_town_specials.images.local_preview_compositor import (
    compose_local_blueprint_preview,
    validate_exact_icon_16,
)


def _png(image: Image.Image, format_name: str = "PNG") -> bytes:
    output = io.BytesIO()
    image.save(output, format=format_name)
    return output.getvalue()


def _icon() -> Image.Image:
    icon = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for x in range(3, 13):
        icon.putpixel((x, 8), (86, 136, 59, 255))
    return icon


def _presentation(name: str = "桂花乌龙奶茶") -> PresentationSpec:
    return PresentationSpec(
        displayName=name,
        internalName="OsmanthusOolongTea",
        categoryLabel="饮品",
        description="清香的乌龙茶底配上桂花蜜，适合秋天的鹈鹕镇午后。" * 4,
        tags=["fall"],
    )


def _gameplay(buff: BuffSpec | None = None) -> GameplaySpec:
    return GameplaySpec(
        ingredients=[
            GameIngredient(
                itemId="256",
                displayName="Tomato",
                quantity=1,
                mappingReason="catalog selection",
                catalogVersion="stardew-1.6.15-v1",
            )
        ],
        recovery=RecoverySpec(edibility=40),
        buff=buff,
        sellPrice=220,
        isDrink=True,
    )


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


@pytest.mark.parametrize("language", [Language.ZH_CN, Language.EN_US])
def test_preview_is_960x720_and_deterministic(language: Language) -> None:
    cover = _png(Image.new("RGB", (1600, 900), (200, 150, 90)), "JPEG")
    buff = BuffSpec(
        id="focus",
        durationMinutes=120,
        attributes=BuffAttributes(speed=1, maxStamina=30, luckLevel=2),
    )
    args = (cover, _png(_icon()), _presentation(), _gameplay(buff), language)

    first = compose_local_blueprint_preview(*args)
    second = compose_local_blueprint_preview(*args)

    assert first == second
    with Image.open(io.BytesIO(first)) as image:
        assert image.format == "PNG"
        assert image.size == (960, 720)
        # The card (outer #3B2313 border, #F6C76A header) sits in the top-right corner.
        rgb = image.convert("RGB")
        assert rgb.getpixel((960 - 28 - 2, 28 + 2)) == (59, 35, 19)
        assert rgb.getpixel((960 - 28 - 12, 28 + 12)) == (246, 199, 106)
        # The cover remains visible on the left.
        cover_pixel = rgb.getpixel((40, 600))
        assert all(abs(a - b) <= 3 for a, b in zip(cover_pixel, (200, 150, 90), strict=True))


def test_preview_embeds_icon_with_nearest_neighbour_scaling() -> None:
    preview = compose_local_blueprint_preview(
        _png(Image.new("RGB", (960, 720), (10, 20, 30))),
        _png(_icon()),
        _presentation("Tea"),
        _gameplay(),
        Language.EN_US,
    )

    with Image.open(io.BytesIO(preview)) as image:
        colors = {color for _count, color in image.convert("RGB").getcolors(1_000_000) or []}
    assert (86, 136, 59) in colors


@pytest.mark.skipif(sys.platform != "win32", reason="Windows CJK font discovery")
def test_windows_uses_a_cjk_truetype_font() -> None:
    font = compositor._font(17)

    assert font.getlength("鹈") > 0
    assert hasattr(font, "path")
    assert str(font.path).lower().endswith((".ttc", ".ttf"))


def test_unreadable_cover_is_rejected() -> None:
    with pytest.raises(AppError) as error:
        compose_local_blueprint_preview(
            b"not an image", _png(_icon()), _presentation(), _gameplay(), Language.ZH_CN
        )

    assert error.value.http_status == 422


def test_wrap_never_starts_a_line_with_closing_punctuation() -> None:
    font = compositor._font(15)
    text = "秋收的南瓜慢火熬成奶油浓汤，暖胃又暖心。"
    width = int(font.getlength("秋收的南瓜慢火熬成奶油浓汤，暖胃又暖心"))

    lines = compositor._wrap(text, font, width, max_lines=3)

    assert all(line[:1] not in "。，、！？" for line in lines)
    assert "".join(lines) == text
