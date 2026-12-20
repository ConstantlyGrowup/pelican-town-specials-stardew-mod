"""Out-of-the-box onboarding (Tech Pack T5B).

* First start seeds six showcase dishes (three Star9ucks three-picture dishes,
  three KuTea two-picture dishes) and two sample menus from
  ``resources/onboarding/seed-pack/``. ``app-state/onboarding-state.json``
  makes this happen exactly once: dishes or menus the user deletes later are
  never forced back, but Settings can restore them on request.
* The Create page offers three pre-baked real sample dishes from
  ``resources/onboarding/precached-dishes/``: choosing one creates a real
  REVIEWABLE Ask Gus draft with zero provider calls and no trial usage.

Everything here is marked ``CACHE_REUSED`` / ``SEEDED`` and therefore never
reaches the canonical memory. Missing resources are skipped quietly.
"""

from __future__ import annotations

import io
import json
import logging
import re
from dataclasses import dataclass, field
from pathlib import Path
from threading import Lock
from typing import Any
from uuid import UUID, uuid4

from PIL import Image
from pydantic import Field, field_validator

from pelican_town_specials.domain.archive import ArchivedDish, compute_content_hash
from pelican_town_specials.domain.assets import AssetKind, MediaType
from pelican_town_specials.domain.common import Language, StrictModel, utc_now
from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.domain.menu import MenuRecord
from pelican_town_specials.persistence.asset_store import AssetMetadata, FileAssetStore
from pelican_town_specials.persistence.atomic import (
    atomic_write_json,
    read_json_with_backup,
)
from pelican_town_specials.persistence.menu_repository import (
    MenuNotFoundError,
    MenuRepository,
)
from pelican_town_specials.persistence.repositories import (
    ArchiveRepository,
    DraftRepository,
    parse_archived_dish,
    parse_draft_record,
)
from pelican_town_specials.persistence.workspace import WorkspacePaths

from .drafts import DraftView

ONBOARDING_DIR = Path("resources") / "onboarding"
ONBOARDING_STATE_FILE = "onboarding-state.json"
SEED_MANIFEST = Path("seed-pack") / "seed-manifest.json"
PRECACHED_MANIFEST = Path("precached-dishes") / "precached-manifest.json"
SEED_PROMPT_VERSION = "onboarding-seed-v1"
SAMPLE_PROMPT_VERSION = "onboarding-sample-v1"
_DEFAULT_LANGUAGE = Language.ZH_CN.value
_SAMPLE_ID = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")
_PHOTO_URL = "/api/v1/onboarding/precached-samples/{sample_id}/photo"

_logger = logging.getLogger(__name__)


# --- API models ------------------------------------------------------------------


def _coerce_language(value: object) -> object:
    return Language(value) if isinstance(value, str) else value


class PrecachedSampleView(StrictModel):
    sample_id: str
    display_name: str
    category_label: str
    description: str
    has_preview: bool
    photo_url: str


class PrecachedSamplesView(StrictModel):
    items: list[PrecachedSampleView]


class CreateSampleDraftRequest(StrictModel):
    language: Language = Language.ZH_CN
    generate_preview: bool = False

    @field_validator("language", mode="before")
    @classmethod
    def _language(cls, value: object) -> object:
        return _coerce_language(value)


class RestoreSamplesRequest(StrictModel):
    language: Language = Language.ZH_CN

    @field_validator("language", mode="before")
    @classmethod
    def _language(cls, value: object) -> object:
        return _coerce_language(value)


class RestoreSamplesView(StrictModel):
    restored_dish_count: int = Field(ge=0)
    restored_menu_count: int = Field(ge=0)


# --- persisted state -----------------------------------------------------------------


@dataclass
class OnboardingState:
    seed_version: str
    seeded_at: str
    # Aligned with the seed manifest order; a slot points at the current copy.
    seeded_dish_ids: list[str] = field(default_factory=list)
    seeded_menu_ids: list[str] = field(default_factory=list)

    def to_json(self) -> dict[str, Any]:
        return {
            "schemaVersion": 1,
            "seedVersion": self.seed_version,
            "seededAt": self.seeded_at,
            "seededDishIds": list(self.seeded_dish_ids),
            "seededMenuIds": list(self.seeded_menu_ids),
        }


def _parse_state(payload: object) -> OnboardingState:
    if not isinstance(payload, dict) or payload.get("schemaVersion") != 1:
        raise ValueError("unsupported onboarding state")
    dish_ids = payload.get("seededDishIds", [])
    menu_ids = payload.get("seededMenuIds", [])
    if not isinstance(dish_ids, list) or not isinstance(menu_ids, list):
        raise TypeError("onboarding ids must be arrays")
    return OnboardingState(
        seed_version=str(payload.get("seedVersion", "")),
        seeded_at=str(payload.get("seededAt", "")),
        seeded_dish_ids=[str(value) for value in dish_ids],
        seeded_menu_ids=[str(value) for value in menu_ids],
    )


# --- service ---------------------------------------------------------------------------


class OnboardingService:
    def __init__(
        self,
        *,
        workspace: WorkspacePaths,
        resources_dir: Path,
        archives: ArchiveRepository,
        assets: FileAssetStore,
        menus: MenuRepository,
        drafts: DraftRepository,
        template_ids: frozenset[str] | None = None,
    ) -> None:
        self._workspace = workspace
        self._resources = resources_dir
        self._archives = archives
        self._assets = assets
        self._menus = menus
        self._drafts = drafts
        self._template_ids = template_ids
        self._lock = Lock()

    @property
    def state_path(self) -> Path:
        return self._workspace.app_state_dir / ONBOARDING_STATE_FILE

    # seeding
    def seed_if_needed(self, language: str = _DEFAULT_LANGUAGE) -> bool:
        """Seed once per workspace; never raises (startup must not fail)."""
        try:
            with self._lock:
                if self.state_path.exists() or self.state_path.with_suffix(".json.bak").exists():
                    return False
                manifest = self._seed_manifest()
                if manifest is None:
                    return False
                state = OnboardingState(
                    seed_version=str(manifest.get("seedVersion", "")),
                    seeded_at=_iso_now(),
                )
                self._fill_missing(manifest, state, language)
                atomic_write_json(self.state_path, state.to_json())
                return True
        except Exception:
            _logger.warning("onboarding seed skipped", exc_info=True)
            return False

    def restore_samples(self, request: RestoreSamplesRequest) -> RestoreSamplesView:
        with self._lock:
            manifest = self._seed_manifest()
            if manifest is None:
                raise _samples_unavailable()
            state = self._read_state() or OnboardingState(
                seed_version=str(manifest.get("seedVersion", "")), seeded_at=_iso_now()
            )
            dishes, menus = self._fill_missing(manifest, state, request.language.value)
            atomic_write_json(self.state_path, state.to_json())
            return RestoreSamplesView(restored_dish_count=dishes, restored_menu_count=menus)

    def _fill_missing(
        self, manifest: dict[str, Any], state: OnboardingState, language: str
    ) -> tuple[int, int]:
        active = {str(dish.dish_id) for dish in self._archives.list_active()}
        seed_dishes = list(manifest.get("dishes", []))
        seed_menus = list(manifest.get("menus", []))
        state.seeded_dish_ids += [""] * (len(seed_dishes) - len(state.seeded_dish_ids))
        state.seeded_menu_ids += [""] * (len(seed_menus) - len(state.seeded_menu_ids))

        replaced: dict[str, str] = {}
        key_to_id: dict[str, str] = {}
        restored_dishes = 0
        for index, entry in enumerate(seed_dishes):
            current = state.seeded_dish_ids[index]
            if current and current in active:
                key_to_id[entry["dishId"]] = current
                continue
            dish = self._archive_seed_dish(entry, language, manifest)
            if current:
                replaced[current] = str(dish.dish_id)
            state.seeded_dish_ids[index] = str(dish.dish_id)
            key_to_id[entry["dishId"]] = str(dish.dish_id)
            restored_dishes += 1

        restored_menus = 0
        for index, entry in enumerate(seed_menus):
            current = state.seeded_menu_ids[index]
            existing = self._existing_menu(current)
            if existing is not None:
                if replaced:
                    self._repoint_menu(existing, replaced)
                continue
            record = self._seed_menu(entry, key_to_id, language)
            self._menus.save(record)
            state.seeded_menu_ids[index] = str(record.menu_id)
            restored_menus += 1
        return restored_dishes, restored_menus

    def _archive_seed_dish(self, entry: dict[str, Any], language: str, manifest: dict[str, Any]) -> ArchivedDish:
        base = self._resources / "seed-pack"
        assets = entry["assets"]
        loc = _localized(entry["localizations"], language)
        cover = self._put(base / assets["cover"], AssetKind.ORIGINAL_IMAGE)
        icon = self._put(base / assets["icon16"], AssetKind.ICON_16, exact=(16, 16))
        preview = (
            self._put(base / assets["preview"], AssetKind.PREVIEW)
            if entry.get("hasPreview") and assets.get("preview")
            else None
        )
        visuals = {
            "visualBrief": _brief(loc),
            "generatedArtAssetId": None,
            "previewAssetId": preview,
            "iconSourceAssetId": icon,
            "icon16AssetId": icon,
            "sourceRevision": 1,
            "promptVersion": SEED_PROMPT_VERSION,
        }
        payload = {
            "schemaVersion": 1,
            "dishId": str(uuid4()),
            "archiveRevision": 1,
            "archivedAt": utc_now().isoformat(),
            "presentation": loc["presentation"],
            "gameplay": loc["gameplay"],
            "visuals": visuals,
            "contentHash": "0" * 64,
            "internalProvenance": _provenance(f"seed:{manifest.get('seedVersion', '')}"),
            "sourceDraftId": str(uuid4()),
            "source": {"originalImageAssetId": cover, "language": language},
            "origin": "SEEDED",
        }
        draft = parse_archived_dish(payload)
        payload["contentHash"] = compute_content_hash(draft.presentation, draft.gameplay, draft.visuals)
        dish = parse_archived_dish(payload)
        return self._archives.add_immutable(dish, idempotency_key=f"onboarding-seed:{dish.dish_id}")

    def _seed_menu(self, entry: dict[str, Any], key_to_id: dict[str, str], language: str) -> MenuRecord:
        loc = _localized(entry.get("localizations", {}), language)
        menu_id = uuid4()
        now = utc_now()
        items = []
        for order, item in enumerate(sorted(entry.get("items", []), key=lambda raw: raw.get("orderIndex", 0))):
            dish_id = key_to_id.get(item.get("dishId", ""))
            if dish_id is None:
                continue
            items.append(
                {
                    "block_id": uuid4(),
                    "dish_id": dish_id,
                    "display_mode": item.get("displayMode", "ORIGINAL"),
                    "title_override": item.get("titleOverride"),
                    "blurb_override": item.get("blurbOverride"),
                    "price_label_override": item.get("priceLabelOverride"),
                    "order_index": order,
                    "x": item.get("x"),
                    "y": item.get("y"),
                    "w": item.get("w"),
                    "h": item.get("h"),
                }
            )
        template_id = entry.get("templateId", "")
        if self._template_ids is not None and template_id not in self._template_ids:
            template_id = min(self._template_ids) if self._template_ids else template_id
        return MenuRecord.model_validate(
            {
                "menu_id": menu_id,
                "menu_slug": self._unique_slug(str(entry.get("menuSlug", f"menu-{menu_id.hex[:8]}"))),
                "title": loc.get("title") or entry.get("menuId", "Menu"),
                "subtitle": loc.get("subtitle"),
                "template_id": template_id,
                "layout_preset": entry.get("layoutPreset", "FOUR_GRID"),
                "items": items,
                "origin": "SEEDED",
                "created_at": now,
                "updated_at": now,
            }
        )

    def _existing_menu(self, menu_id: str) -> MenuRecord | None:
        if not menu_id:
            return None
        try:
            return self._menus.get(UUID(menu_id))
        except (MenuNotFoundError, ValueError):
            return None

    def _repoint_menu(self, menu: MenuRecord, replaced: dict[str, str]) -> None:
        if not any(str(item.dish_id) in replaced for item in menu.items):
            return
        items = [
            item.model_copy(update={"dish_id": UUID(replaced.get(str(item.dish_id), str(item.dish_id)))})
            for item in menu.items
        ]
        self._menus.save(menu.model_copy(update={"items": items, "updated_at": utc_now()}))

    def _unique_slug(self, slug: str) -> str:
        taken = {menu.menu_slug for menu in self._menus.list()}
        if slug not in taken:
            return slug
        for counter in range(2, 1000):
            candidate = f"{slug[:40]}-{counter}"
            if candidate not in taken:
                return candidate
        return f"menu-{uuid4().hex[:8]}"

    # pre-baked samples
    def list_samples(self, language: Language) -> PrecachedSamplesView:
        manifest = self._precached_manifest()
        items: list[PrecachedSampleView] = []
        for sample in manifest.get("samples", []) if manifest else []:
            sample_id = sample.get("sampleId", "")
            if not _SAMPLE_ID.fullmatch(sample_id):
                continue
            presentation = _localized(sample["localizations"], language.value)["presentation"]
            items.append(
                PrecachedSampleView(
                    sample_id=sample_id,
                    display_name=presentation["displayName"],
                    category_label=presentation["categoryLabel"],
                    description=presentation["description"],
                    has_preview=bool(sample.get("assets", {}).get("preview")),
                    photo_url=_PHOTO_URL.format(sample_id=sample_id),
                )
            )
        return PrecachedSamplesView(items=items)

    def sample_photo(self, sample_id: str) -> bytes:
        sample = self._sample(sample_id)
        try:
            return self._sample_file(sample["assets"]["photo"]).read_bytes()
        except (OSError, KeyError, ValueError) as exc:
            raise _sample_not_found() from exc

    def create_sample_draft(self, sample_id: str, request: CreateSampleDraftRequest) -> DraftView:
        """A real REVIEWABLE Ask Gus draft from pre-baked results: 0 provider calls, 0 trial use."""
        sample = self._sample(sample_id)
        language = request.language.value
        loc = _localized(sample["localizations"], language)
        assets = sample["assets"]
        try:
            photo = self._put(self._sample_file(assets["photo"]), AssetKind.ORIGINAL_IMAGE)
            icon = self._put(self._sample_file(assets["icon16"]), AssetKind.ICON_16, exact=(16, 16))
            preview = (
                self._put(self._sample_file(assets["preview"]), AssetKind.PREVIEW)
                if request.generate_preview and assets.get("preview")
                else None
            )
        except (OSError, KeyError, ValueError) as exc:
            raise _samples_unavailable() from exc
        now = utc_now().isoformat()
        draft = parse_draft_record(
            {
                "schemaVersion": 1,
                "draftId": str(uuid4()),
                "mode": "ASK_GUS",
                "baseTemplateVersion": None,
                "status": "REVIEWABLE",
                "revision": 1,
                "source": {"originalImageAssetId": photo, "contextText": None, "language": language},
                "analysis": loc.get("analysis"),
                "presentation": loc["presentation"],
                "gameplay": loc["gameplay"],
                "visuals": {
                    "visualBrief": _brief(loc),
                    "generatedArtAssetId": None,
                    "previewAssetId": preview,
                    "iconSourceAssetId": icon,
                    "icon16AssetId": icon,
                    "sourceRevision": 1,
                    "promptVersion": SAMPLE_PROMPT_VERSION,
                },
                "provenance": _provenance(f"sample:{sample_id}"),
                "activeAttemptId": None,
                "lastAttemptId": None,
                "lastError": None,
                "createdAt": now,
                "updatedAt": now,
                "archivedDishId": None,
            }
        )
        saved = self._drafts.save(draft, expected_revision=None)
        return DraftView.from_draft(saved)

    # helpers
    def _seed_manifest(self) -> dict[str, Any] | None:
        return _read_manifest(self._resources / SEED_MANIFEST)

    def _precached_manifest(self) -> dict[str, Any] | None:
        return _read_manifest(self._resources / PRECACHED_MANIFEST)

    def _read_state(self) -> OnboardingState | None:
        try:
            return read_json_with_backup(self.state_path, _parse_state)
        except (OSError, ValueError, TypeError):
            return None

    def _sample(self, sample_id: str) -> dict[str, Any]:
        if not _SAMPLE_ID.fullmatch(sample_id):
            raise _sample_not_found()
        manifest = self._precached_manifest() or {}
        for sample in manifest.get("samples", []):
            if sample.get("sampleId") == sample_id:
                return dict(sample)
        raise _sample_not_found()

    def _sample_file(self, relative: str) -> Path:
        root = (self._resources / "precached-dishes").resolve()
        path = (root / relative).resolve()
        if not path.is_relative_to(root) or path.suffix != ".png":
            raise ValueError("sample file escapes the sample library")
        return path

    def _put(self, path: Path, kind: AssetKind, *, exact: tuple[int, int] | None = None) -> str:
        data = path.read_bytes()
        with Image.open(io.BytesIO(data)) as image:
            size = image.size
            image_format = image.format
        if image_format != "PNG" or (exact is not None and size != exact):
            raise ValueError(f"unexpected onboarding picture {path.name}")
        ref = self._assets.put(
            data,
            AssetMetadata(
                kind=kind,
                mediaType=MediaType.PNG,
                fileExtension=".png",
                width=size[0],
                height=size[1],
            ),
        )
        return str(ref.asset_id)


def _read_manifest(path: Path) -> dict[str, Any] | None:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return payload if isinstance(payload, dict) else None


def _localized(localizations: dict[str, Any], language: str) -> dict[str, Any]:
    for candidate in (language, _DEFAULT_LANGUAGE):
        if candidate in localizations:
            return dict(localizations[candidate])
    return dict(next(iter(localizations.values())))


def _brief(loc: dict[str, Any]) -> str:
    analysis = loc.get("analysis") or {}
    text = analysis.get("summary") or loc["presentation"].get("description") or "Onboarding sample"
    return str(text)[:1500]


def _provenance(prompt_version: str) -> dict[str, Any]:
    return {
        "mode": "ASK_GUS",
        "authorityByField": {},
        "promptVersions": {"onboarding": prompt_version[:80]},
        "generationSource": "CACHE_REUSED",
        "cacheEligibility": False,
    }


def _iso_now() -> str:
    return utc_now().isoformat().replace("+00:00", "Z")


def _sample_not_found() -> AppError:
    return AppError(
        code="PTS_ONBOARDING_SAMPLE_NOT_FOUND",
        message="体验样菜不存在。",
        http_status=404,
        details={},
        retryable=False,
    )


def _samples_unavailable() -> AppError:
    return AppError(
        code="PTS_ONBOARDING_UNAVAILABLE",
        message="示范内容不可用，请重新安装应用后再试。",
        http_status=503,
        details={},
        retryable=False,
    )
