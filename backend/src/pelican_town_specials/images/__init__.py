"""Deterministic local dish image pipeline: normalization and icons.

Ask Gus and AI-assisted blueprint previews are model-generated (two-image
EDIT). Blueprint 2.0's 0-token previews are composed offline by
``local_preview_compositor``.
"""

from .icon_pipeline import PNGBytes, build_icon_16
from .input_normalizer import MAX_ASSET_BYTES, NormalizedImage, normalize_upload
from .vision_input import downscale_for_vision

__all__ = [
    "MAX_ASSET_BYTES",
    "NormalizedImage",
    "PNGBytes",
    "build_icon_16",
    "downscale_for_vision",
    "normalize_upload",
]
