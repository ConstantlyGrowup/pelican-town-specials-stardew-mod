"""Menu Studio use cases (Tech Pack T4).

* Paper templates come from ``resources/menu-templates/manifest.json`` (Art
  Pack A3) and are served strictly by table lookup.
* Menus reference immutable archived dishes; per-block overrides only change
  how a dish is shown on the paper.
* ``.ptsmenu`` packages are deterministic ZIPs carrying the menu, full dish
  snapshots, their pictures and SHA-256 checksums. Imports are treated as
  hostile input: size and path limits, checksum verification, image
  re-encoding, exact 16×16 icons and gameplay validation all run before
  anything is written. Imported dishes are archived with ``origin=IMPORTED``
  and never reach the Ask Gus canonical memory.
* "Bring into the game" compiles the menu's dishes through the regular
  export pipeline.
"""

from __future__ import annotations

import hashlib
import io
import json
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from typing import Any
from uuid import UUID, uuid4

from pydantic import Field, ValidationError, field_validator

from pelican_town_specials.catalog.gameplay_rules import validate_gameplay
from pelican_town_specials.catalog.repository import VanillaCatalog
from pelican_town_specials.domain.achievements import (
    FIRST_IMPORT_MENU,
    FIRST_MENU_CREATED,
    AchievementRecorder,
    NoopAchievementRecorder,
)
from pelican_town_specials.domain.archive import (
    ArchivedDish,
    ArchiveSource,
    compute_content_hash,
)
from pelican_town_specials.domain.assets import AssetKind, MediaType
from pelican_town_specials.domain.common import Language, StrictModel, utc_now
from pelican_town_specials.domain.dish import VisualSpec
from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.domain.export import ExportRecord, ExportSpec
from pelican_town_specials.domain.menu import (
    MAX_MENU_ITEMS,
    MAX_MENU_PAGES,
    MAX_SELL_PRICE,
    MENU_SLUG_PATTERN,
    MenuImageDisplayMode,
    MenuItemBlock,
    MenuLayoutPreset,
    MenuOrigin,
    MenuRecord,
    effective_sell_price,
    menu_slug_to_pack_slug,
)
from pelican_town_specials.domain.validation import ValidationSeverity
from pelican_town_specials.images.input_normalizer import normalize_upload
from pelican_town_specials.persistence.asset_store import (
    AssetMetadata,
    AssetNotFoundError,
    FileAssetStore,
)
from pelican_town_specials.persistence.menu_repository import (
    MenuNotFoundError,
    MenuRepository,
)
from pelican_town_specials.persistence.repositories import (
    ArchiveRepository,
    parse_archived_dish,
)
from pelican_town_specials.persistence.workspace import WorkspacePaths

from .exports import ExportService

MENU_TEMPLATES_DIR = Path("resources") / "menu-templates"
PACKAGE_FORMAT_VERSION = 1
PACKAGE_EXTENSION = ".ptsmenu"
MAX_PACKAGE_BYTES = 30 * 1024 * 1024
MAX_UNPACKED_BYTES = 60 * 1024 * 1024
MAX_PACKAGE_ENTRIES = 4 + MAX_MENU_ITEMS * 6

MANIFEST_NAME = "menu-manifest.json"
DISHES_NAME = "dishes.json"
CHECKSUMS_NAME = "checksums.json"
_ASSET_NAME = re.compile(
    r"^assets/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(png|jpg|webp)$"
)
_EXTENSION_BY_MEDIA = {MediaType.PNG: "png", MediaType.JPEG: "jpg", MediaType.WEBP: "webp"}
_ZIP_EPOCH = (1980, 1, 1, 0, 0, 0)
_TEMPLATE_ASSET_KINDS = frozenset({"paper", "thumb"})
_TEMPLATE_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
_HEX_COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")
_DEFAULT_PRICE_SUFFIX = "G"
_COVER_ICON_LIMIT = 6


# --- templates ---------------------------------------------------------------


class MenuRectView(StrictModel):
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    width: int = Field(ge=1)
    height: int = Field(ge=1)


class MenuTemplateView(StrictModel):
    template_id: str
    label_zh: str
    label_en: str
    primary_text_color: str
    secondary_text_color: str
    card_background_color: str
    header_safe_rect: MenuRectView
    body_safe_rect: MenuRectView
    paper_url: str
    thumb_url: str


class MenuTemplatesView(StrictModel):
    canvas_width: int = Field(ge=1)
    canvas_height: int = Field(ge=1)
    default_template_id: str
    templates: list[MenuTemplateView]


@dataclass(frozen=True, slots=True)
class _TemplateLibrary:
    view: MenuTemplatesView
    files: dict[tuple[str, str], Path]


class MenuTemplateCatalog:
    """Read-only Art Pack A3 paper library, loaded once and served by lookup."""

    def __init__(self, library_dir: Path) -> None:
        self._library_dir = library_dir
        self._library: _TemplateLibrary | None = None

    def templates(self) -> MenuTemplatesView:
        return self._load().view

    def template_ids(self) -> frozenset[str]:
        return frozenset(template.template_id for template in self._load().view.templates)

    def default_template_id(self) -> str:
        return self._load().view.default_template_id

    def asset(self, template_id: str, asset_kind: str) -> bytes:
        path = self._load().files.get((template_id, asset_kind))
        if path is None:
            raise _template_asset_not_found()
        try:
            return path.read_bytes()
        except OSError as exc:
            raise _template_asset_not_found() from exc

    def _load(self) -> _TemplateLibrary:
        if self._library is None:
            try:
                root = self._library_dir.resolve()
                payload = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
                self._library = _parse_templates(root, payload)
            except (OSError, ValueError, TypeError, KeyError) as exc:
                raise _templates_unavailable() from exc
        return self._library


def _parse_templates(root: Path, payload: Any) -> _TemplateLibrary:
    if not isinstance(payload, dict):
        raise TypeError("menu template manifest must be an object")
    files: dict[tuple[str, str], Path] = {}
    templates: list[MenuTemplateView] = []
    for raw in payload["templates"]:
        template_id = raw["templateId"]
        if not isinstance(template_id, str) or not _TEMPLATE_ID.fullmatch(template_id):
            raise ValueError("invalid template id")
        for kind, key in (("paper", "paperPath"), ("thumb", "thumbPath")):
            files[(template_id, kind)] = _contained_png(root, raw[key])
        colors = [raw["primaryTextColor"], raw["secondaryTextColor"], raw["cardBackgroundColor"]]
        if not all(isinstance(color, str) and _HEX_COLOR.fullmatch(color) for color in colors):
            raise ValueError("template colors must be #RRGGBB")
        templates.append(
            MenuTemplateView(
                template_id=template_id,
                label_zh=raw["labelZh"],
                label_en=raw["labelEn"],
                primary_text_color=colors[0],
                secondary_text_color=colors[1],
                card_background_color=colors[2],
                header_safe_rect=MenuRectView.model_validate(raw["headerSafeRect"]),
                body_safe_rect=MenuRectView.model_validate(raw["bodySafeRect"]),
                paper_url=f"/api/v1/menu-templates/{template_id}/paper",
                thumb_url=f"/api/v1/menu-templates/{template_id}/thumb",
            )
        )
    if not templates:
        raise ValueError("menu template manifest lists no templates")
    default_id = payload.get("defaultTemplateId", templates[0].template_id)
    if default_id not in {template.template_id for template in templates}:
        default_id = templates[0].template_id
    return _TemplateLibrary(
        view=MenuTemplatesView(
            canvas_width=int(payload["canvasWidth"]),
            canvas_height=int(payload["canvasHeight"]),
            default_template_id=default_id,
            templates=templates,
        ),
        files=files,
    )


def _contained_png(root: Path, relative: object) -> Path:
    if not isinstance(relative, str) or not relative.endswith(".png"):
        raise ValueError("template asset must be a PNG path")
    path = (root / relative).resolve()
    if not path.is_relative_to(root):
        raise ValueError("template asset escapes the library")
    return path


# --- API views and requests ----------------------------------------------------


class MenuDishView(StrictModel):
    dish_id: UUID
    display_name: str
    category_label: str
    description: str
    sell_price: int
    is_drink: bool
    original_image_asset_id: UUID | None
    preview_asset_id: UUID | None
    icon_16_asset_id: UUID | None


class MenuItemView(StrictModel):
    block_id: UUID
    dish_id: UUID
    display_mode: MenuImageDisplayMode
    title_override: str | None
    blurb_override: str | None
    price_label_override: str | None
    order_index: int
    page_index: int
    sell_price_override: int | None
    hide_blurb: bool
    x: float | None
    y: float | None
    w: float | None
    h: float | None
    title: str
    blurb: str
    price_label: str
    effective_sell_price: int | None
    dish: MenuDishView | None


class MenuDetailView(StrictModel):
    imported_dish_count: int = Field(default=0, ge=0)
    reused_dish_count: int = Field(default=0, ge=0)
    menu_id: UUID
    menu_slug: str
    title: str
    subtitle: str | None
    author_name: str | None
    effective_author_name: str
    default_author_name: str
    template_id: str
    layout_preset: MenuLayoutPreset
    page_count: int
    items: list[MenuItemView]
    origin: MenuOrigin
    imported_from_author: str | None
    created_at: str
    updated_at: str


class MenuSummaryView(StrictModel):
    menu_id: UUID
    menu_slug: str
    title: str
    subtitle: str | None
    author_name: str | None
    effective_author_name: str
    template_id: str
    layout_preset: MenuLayoutPreset
    page_count: int
    item_count: int
    origin: MenuOrigin
    icon_16_asset_ids: list[UUID]
    updated_at: str


class MenuListView(StrictModel):
    items: list[MenuSummaryView]


def _coerce_uuid(value: object) -> object:
    if isinstance(value, str):
        try:
            return UUID(value)
        except ValueError as exc:
            raise ValueError("must be a UUID") from exc
    return value


class CreateMenuRequest(StrictModel):
    title: str | None = Field(default=None, max_length=60)
    subtitle: str | None = Field(default=None, max_length=120)
    author_name: str | None = Field(default=None, max_length=60)
    template_id: str | None = Field(default=None, max_length=64)
    layout_preset: MenuLayoutPreset | None = None
    dish_ids: list[UUID] = Field(default_factory=list, max_length=MAX_MENU_ITEMS)

    @field_validator("dish_ids", mode="before")
    @classmethod
    def _coerce_dish_ids(cls, value: object) -> object:
        if isinstance(value, list):
            return [_coerce_uuid(item) for item in value]
        return value

    @field_validator("layout_preset", mode="before")
    @classmethod
    def _coerce_layout(cls, value: object) -> object:
        return MenuLayoutPreset(value) if isinstance(value, str) else value


class MenuItemInput(StrictModel):
    block_id: UUID | None = None
    dish_id: UUID
    display_mode: MenuImageDisplayMode = MenuImageDisplayMode.ORIGINAL
    title_override: str | None = Field(default=None, max_length=60)
    blurb_override: str | None = Field(default=None, max_length=400)
    price_label_override: str | None = Field(default=None, max_length=24)
    page_index: int = Field(default=0, ge=0, le=MAX_MENU_PAGES - 1)
    sell_price_override: int | None = Field(default=None, ge=1, le=MAX_SELL_PRICE)
    hide_blurb: bool = False
    x: float | None = Field(default=None, ge=0.0, le=1.0)
    y: float | None = Field(default=None, ge=0.0, le=1.0)
    w: float | None = Field(default=None, ge=0.0, le=1.0)
    h: float | None = Field(default=None, ge=0.0, le=1.0)

    @field_validator("block_id", "dish_id", mode="before")
    @classmethod
    def _coerce_ids(cls, value: object) -> object:
        return _coerce_uuid(value)

    @field_validator("display_mode", mode="before")
    @classmethod
    def _coerce_mode(cls, value: object) -> object:
        return MenuImageDisplayMode(value) if isinstance(value, str) else value

    @field_validator("x", "y", "w", "h", mode="before")
    @classmethod
    def _coerce_float(cls, value: object) -> object:
        return float(value) if isinstance(value, int) and not isinstance(value, bool) else value


class UpdateMenuRequest(StrictModel):
    menu_slug: str = Field(min_length=2, max_length=48)
    title: str = Field(min_length=1, max_length=60)
    subtitle: str | None = Field(default=None, max_length=120)
    author_name: str | None = Field(default=None, max_length=60)
    template_id: str = Field(min_length=1, max_length=64)
    layout_preset: MenuLayoutPreset
    page_count: int = Field(default=1, ge=1, le=MAX_MENU_PAGES)
    items: list[MenuItemInput] = Field(default_factory=list, max_length=MAX_MENU_ITEMS)

    @field_validator("layout_preset", mode="before")
    @classmethod
    def _coerce_layout(cls, value: object) -> object:
        return MenuLayoutPreset(value) if isinstance(value, str) else value


class MenuExportModRequest(StrictModel):
    language: Language = Language.ZH_CN

    @field_validator("language", mode="before")
    @classmethod
    def _coerce_language(cls, value: object) -> object:
        return Language(value) if isinstance(value, str) else value


@dataclass(frozen=True, slots=True)
class MenuPackage:
    filename: str
    data: bytes


# --- service -------------------------------------------------------------------


class MenuService:
    def __init__(
        self,
        *,
        menus: MenuRepository,
        archives: ArchiveRepository,
        assets: FileAssetStore,
        catalog: VanillaCatalog,
        templates: MenuTemplateCatalog,
        exports: ExportService,
        workspace: WorkspacePaths,
        achievements: AchievementRecorder | None = None,
    ) -> None:
        self._import_lock = Lock()
        self._menus = menus
        self._archives = archives
        self._assets = assets
        self._catalog = catalog
        self._templates = templates
        self._exports = exports
        self._workspace = workspace
        self._achievements = (
            achievements if achievements is not None else NoopAchievementRecorder()
        )

    # templates
    def templates(self) -> MenuTemplatesView:
        return self._templates.templates()

    def template_asset(self, template_id: str, asset_kind: str) -> bytes:
        if asset_kind not in _TEMPLATE_ASSET_KINDS:
            raise _template_asset_not_found()
        return self._templates.asset(template_id, asset_kind)

    # CRUD
    def list_menus(self) -> MenuListView:
        dishes = self._active_dishes()
        return MenuListView(items=[self._summary(record, dishes) for record in self._menus.list()])

    def get_menu(self, menu_id: UUID) -> MenuDetailView:
        return self._detail(self._get_record(menu_id), self._active_dishes())

    def create_menu(self, request: CreateMenuRequest) -> MenuDetailView:
        dishes = self._active_dishes()
        dish_ids = list(dict.fromkeys(request.dish_ids))
        self._require_dishes(dish_ids, dishes)
        template_id = request.template_id or self._templates.default_template_id()
        self._require_template(template_id)
        menu_id = uuid4()
        now = utc_now()
        items = [
            MenuItemBlock(
                block_id=uuid4(),
                dish_id=dish_id,
                display_mode=_starting_mode(dishes[dish_id]),
                order_index=index,
            )
            for index, dish_id in enumerate(dish_ids)
        ]
        record = self._validated_record(
            menu_id=menu_id,
            menu_slug=self._unique_slug(f"menu-{menu_id.hex[:8]}", menu_id),
            title=(request.title or "").strip() or _default_title(len(items)),
            subtitle=request.subtitle,
            author_name=request.author_name,
            template_id=template_id,
            layout_preset=request.layout_preset or _preset_for(len(items)),
            items=items,
            origin="LOCAL",
            imported_from_author=None,
            created_at=now,
            updated_at=now,
        )
        self._menus.save(record)
        return self._detail(record, dishes)

    def update_menu(self, menu_id: UUID, request: UpdateMenuRequest) -> MenuDetailView:
        current = self._get_record(menu_id)
        dishes = self._active_dishes()
        known_dish_ids = {item.dish_id for item in current.items}
        # Keep blocks of dishes deleted since they were added; reject unknown new ones.
        new_ids = [item.dish_id for item in request.items if item.dish_id not in known_dish_ids]
        self._require_dishes(new_ids, dishes)
        self._require_template(request.template_id)
        if not MENU_SLUG_PATTERN.fullmatch(request.menu_slug):
            raise _menu_invalid("menuSlug", "menuSlug must match ^[a-z0-9][a-z0-9-]{1,47}$")
        if self._slug_taken(request.menu_slug, menu_id):
            raise _menu_invalid("menuSlug", "another menu already uses this menuSlug")
        if any(item.page_index >= request.page_count for item in request.items):
            raise _menu_invalid("pageIndex", "every item pageIndex must be below pageCount")
        seen_blocks: set[UUID] = set()
        items: list[MenuItemBlock] = []
        for index, item in enumerate(request.items):
            block_id = item.block_id if item.block_id and item.block_id not in seen_blocks else uuid4()
            seen_blocks.add(block_id)
            dish = dishes.get(item.dish_id)
            items.append(
                MenuItemBlock(
                    block_id=block_id,
                    dish_id=item.dish_id,
                    display_mode=_fit_mode(item.display_mode, dish),
                    title_override=item.title_override,
                    blurb_override=item.blurb_override,
                    price_label_override=item.price_label_override,
                    order_index=index,
                    page_index=item.page_index,
                    sell_price_override=item.sell_price_override,
                    hide_blurb=item.hide_blurb,
                    x=item.x,
                    y=item.y,
                    w=item.w,
                    h=item.h,
                )
            )
        record = self._validated_record(
            menu_id=current.menu_id,
            menu_slug=request.menu_slug,
            title=request.title,
            subtitle=request.subtitle,
            author_name=request.author_name,
            template_id=request.template_id,
            layout_preset=request.layout_preset,
            page_count=request.page_count,
            items=items,
            origin=current.origin,
            imported_from_author=current.imported_from_author,
            created_at=current.created_at,
            updated_at=utc_now(),
        )
        self._menus.save(record)
        if current.origin != "SEEDED":
            # Tech Pack T7C: the first save of a menu of the player's own.
            self._achievements.record(FIRST_MENU_CREATED)
        return self._detail(record, dishes)

    def delete_menu(self, menu_id: UUID) -> None:
        try:
            self._menus.delete(menu_id)
        except MenuNotFoundError as exc:
            raise _menu_not_found() from exc

    # bring into the game
    def export_mod(
        self, menu_id: UUID, request: MenuExportModRequest, *, idempotency_key: str
    ) -> ExportRecord:
        record = self._get_record(menu_id)
        dishes = self._active_dishes()
        dish_ids = list(dict.fromkeys(item.dish_id for item in _ordered(record.items)))
        if not dish_ids:
            raise _menu_empty()
        missing = [str(dish_id) for dish_id in dish_ids if dish_id not in dishes]
        if missing:
            raise _menu_dishes_missing(missing)
        # Tech Pack T4B: the menu's name, blurb and price edits go into the mod.
        # The overrides live only in memory; the cookbook dish never changes.
        overrides: dict[UUID, ArchivedDish] = {}
        for block in _ordered(record.items):
            if block.dish_id not in overrides:
                overrides[block.dish_id] = _menu_dish(dishes[block.dish_id], block)
        spec = ExportSpec.model_validate(
            {
                "dish_ids": dish_ids,
                "pack_display_name": record.title[:80],
                "pack_slug": menu_slug_to_pack_slug(record.menu_slug),
                "version": "1.0.0",
                "description": (record.subtitle or record.title)[:200],
                "language": request.language,
            }
        )
        return self._exports.create_export(
            spec,
            idempotency_key=idempotency_key,
            dish_overrides=overrides,
            author_name=record.author_name,
        )

    # .ptsmenu export
    def export_package(self, menu_id: UUID) -> MenuPackage:
        record = self._get_record(menu_id)
        dishes = self._active_dishes()
        dish_ids = list(dict.fromkeys(item.dish_id for item in _ordered(record.items)))
        missing = [str(dish_id) for dish_id in dish_ids if dish_id not in dishes]
        if missing:
            raise _menu_dishes_missing(missing)
        files: dict[str, bytes] = {}
        snapshots: list[dict[str, Any]] = []
        for dish_id in dish_ids:
            dish = dishes[dish_id]
            snapshots.append(dish.model_dump(by_alias=True, mode="json"))
            for asset_id in _dish_asset_ids(dish):
                name, data = self._asset_entry(asset_id)
                files[name] = data
        manifest = {
            "packageFormatVersion": PACKAGE_FORMAT_VERSION,
            "app": "PelicanTownSpecials",
            "author": self._effective_author(record),
            "menu": record.model_dump(by_alias=True, mode="json"),
        }
        files[MANIFEST_NAME] = _json_bytes(manifest)
        files[DISHES_NAME] = _json_bytes({"dishes": snapshots})
        checksums = {
            "algorithm": "sha256",
            "files": {name: hashlib.sha256(data).hexdigest() for name, data in sorted(files.items())},
        }
        files[CHECKSUMS_NAME] = _json_bytes(checksums)
        data = _deterministic_zip(files)
        if len(data) > MAX_PACKAGE_BYTES:
            raise _package_too_large()
        return MenuPackage(filename=f"{record.menu_slug}{PACKAGE_EXTENSION}", data=data)

    # .ptsmenu import
    def import_package(self, data: bytes) -> MenuDetailView:
        # Two simultaneous uploads must not both pass the read-before-write check.
        with self._import_lock:
            return self._import_package(data)

    def _import_package(self, data: bytes) -> MenuDetailView:
        entries = _read_package(data)
        manifest = _load_json_entry(entries, MANIFEST_NAME)
        if not isinstance(manifest, dict) or manifest.get("packageFormatVersion") != PACKAGE_FORMAT_VERSION:
            raise _package_invalid("unsupported package format")
        try:
            menu = MenuRecord.model_validate(manifest.get("menu"))
        except ValidationError as exc:
            raise _package_invalid("menu is malformed") from exc
        dishes_payload = _load_json_entry(entries, DISHES_NAME)
        raw_dishes = dishes_payload.get("dishes") if isinstance(dishes_payload, dict) else None
        if not isinstance(raw_dishes, list) or len(raw_dishes) > MAX_MENU_ITEMS:
            raise _package_invalid("dishes are malformed")
        dishes: dict[UUID, ArchivedDish] = {}
        for raw in raw_dishes:
            try:
                dish = parse_archived_dish(raw)
            except (ValidationError, ValueError, TypeError) as exc:
                raise _package_invalid("a dish snapshot is malformed") from exc
            if dish.dish_id in dishes or dish.visuals.icon_16_asset_id is None:
                raise _package_invalid("duplicate dish ID or missing pixel icon")
            dishes[dish.dish_id] = dish
        referenced = {item.dish_id for item in menu.items}
        if not referenced <= dishes.keys():
            raise _package_invalid("the menu references a dish that is not in the package")

        # Validate every dish and decode every picture before writing anything.
        prepared: list[tuple[ArchivedDish, dict[UUID, tuple[bytes, AssetKind, MediaType, int, int]]]] = []
        asset_files = {
            UUID(match.group(1)): name
            for name in entries
            if (match := _ASSET_NAME.fullmatch(name))
        }
        for dish in dishes.values():
            report = validate_gameplay(dish.gameplay, self._catalog)
            errors = [issue for issue in report.issues if issue.severity is ValidationSeverity.ERROR]
            if errors:
                raise _package_gameplay_invalid(dish.presentation.display_name, [issue.code for issue in errors])
            images: dict[UUID, tuple[bytes, AssetKind, MediaType, int, int]] = {}
            for asset_id, kind in _dish_asset_kinds(dish):
                name = asset_files.get(asset_id)
                if name is None:
                    raise _package_invalid("a dish picture is missing from the package")
                images[asset_id] = _sanitize_image(entries[name], kind)
            prepared.append((dish, images))

        local_fps: dict[UUID, str] = {}
        existing: dict[str, ArchivedDish] = {}
        for local in self._archives.list_active():
            if local.visuals.icon_16_asset_id is None:
                continue
            try:
                pictures = {key: self._asset_entry(key)[1] for key in _fingerprint_assets(local)}
            except AppError:
                # An unrelated incomplete dish must not block a valid import.
                continue
            fp = _dish_fingerprint(local, pictures)
            local_fps[local.dish_id] = fp
            existing.setdefault(fp, local)

        incoming: dict[UUID, str] = {}
        for dish, images in prepared:
            # Re-encoding JPEG is lossy. Match the source bytes for a local
            # export, or the sanitized bytes actually persisted by an import.
            raw = {key: entries[asset_files[key]] for key in _fingerprint_assets(dish)}
            original_fp = _dish_fingerprint(dish, raw)
            incoming[dish.dish_id] = original_fp if original_fp in existing else _dish_fingerprint(
                dish, {key: image[0] for key, image in images.items()}
            )

        template = (menu.template_id if menu.template_id in self._templates.template_ids()
                    else self._templates.default_template_id())
        signed = _author(menu.author_name)
        author = signed or menu.imported_from_author or _author(manifest.get("author"))
        target = menu.model_copy(
            update={"template_id": template, "author_name": signed, "imported_from_author": author}
        )
        # The creator's own unsigned (or seeded) copy has no author to compare.
        candidates = {_menu_fingerprint(target, incoming), _menu_fingerprint(menu, incoming)}
        for saved in self._menus.list():
            if not all(block.dish_id in local_fps for block in saved.items):
                continue
            if _menu_fingerprint(saved, local_fps) in candidates:
                raise _error(
                    "PTS_MENU_DUPLICATE", "This menu already exists in the workshop.", 409,
                    {"existingMenuId": str(saved.menu_id), "existingMenuTitle": saved.title},
                )

        now = utc_now()
        id_map: dict[UUID, UUID] = {}
        reused_count = 0
        for dish, images in prepared:
            fingerprint = incoming[dish.dish_id]
            reused = existing.get(fingerprint)
            if reused is not None:
                id_map[dish.dish_id] = reused.dish_id
                reused_count += 1
                continue
            asset_map: dict[UUID, UUID] = {}
            for old_id, (payload, kind, media_type, width, height) in images.items():
                ref = self._assets.put(
                    payload,
                    AssetMetadata(
                        kind=kind,
                        mediaType=media_type,
                        fileExtension=f".{_EXTENSION_BY_MEDIA[media_type]}",
                        width=width,
                        height=height,
                    ),
                )
                asset_map[old_id] = ref.asset_id
            imported = _imported_dish(dish, asset_map, now)
            self._archives.add_immutable(imported, idempotency_key=f"ptsmenu-import:{imported.dish_id}")
            id_map[dish.dish_id] = imported.dish_id
            existing[fingerprint] = imported

        menu_id = uuid4()
        record = self._validated_record(
            menu_id=menu_id,
            menu_slug=self._unique_slug(menu.menu_slug, menu_id),
            title=menu.title,
            subtitle=menu.subtitle,
            author_name=signed,
            template_id=template,
            layout_preset=menu.layout_preset,
            page_count=menu.page_count,
            items=[
                MenuItemBlock.model_validate(
                    {
                        **item.model_dump(),
                        "block_id": uuid4(),
                        "dish_id": id_map[item.dish_id],
                    }
                )
                for item in _ordered(menu.items)
            ],
            origin="IMPORTED",
            imported_from_author=author,
            created_at=now,
            updated_at=now,
        )
        self._menus.save(record)
        # Tech Pack T7C: fire-and-forget, never fails the import.
        self._achievements.record(FIRST_IMPORT_MENU)
        self._achievements.check_collection()
        return self._detail(record, self._active_dishes()).model_copy(update={
            "imported_dish_count": len(prepared) - reused_count, "reused_dish_count": reused_count,
        })

    # helpers
    def _effective_author(self, record: MenuRecord) -> str:
        """The one name shown and shared for a menu (Tech Pack T9D)."""
        return record.author_name or record.imported_from_author or self._workspace.author_name

    def _get_record(self, menu_id: UUID) -> MenuRecord:
        try:
            return self._menus.get(menu_id)
        except MenuNotFoundError as exc:
            raise _menu_not_found() from exc

    def _active_dishes(self) -> dict[UUID, ArchivedDish]:
        return {dish.dish_id: dish for dish in self._archives.list_active()}

    def _require_dishes(self, dish_ids: list[UUID], dishes: dict[UUID, ArchivedDish]) -> None:
        missing = [str(dish_id) for dish_id in dish_ids if dish_id not in dishes]
        if missing:
            raise _menu_dishes_missing(missing)

    def _require_template(self, template_id: str) -> None:
        if template_id not in self._templates.template_ids():
            raise _menu_invalid("templateId", "unknown paper template")

    def _slug_taken(self, slug: str, menu_id: UUID) -> bool:
        return any(other.menu_slug == slug and other.menu_id != menu_id for other in self._menus.list())

    def _unique_slug(self, slug: str, menu_id: UUID) -> str:
        taken = {other.menu_slug for other in self._menus.list() if other.menu_id != menu_id}
        if slug not in taken:
            return slug
        base = slug[:40].rstrip("-")
        for counter in range(2, 1000):
            candidate = f"{base}-{counter}"
            if candidate not in taken:
                return candidate
        return f"menu-{menu_id.hex[:8]}"

    def _validated_record(self, **fields: Any) -> MenuRecord:
        try:
            return MenuRecord.model_validate(fields)
        except ValidationError as exc:
            raise _menu_invalid("menu", str(exc.errors()[0].get("msg", "invalid menu"))) from exc

    def _asset_entry(self, asset_id: UUID) -> tuple[str, bytes]:
        try:
            ref = self._assets.stat(asset_id)
            with self._assets.open(ref) as handle:
                data = handle.read()
        except (AssetNotFoundError, ValueError, OSError) as exc:
            raise _menu_asset_missing(str(asset_id)) from exc
        extension = _EXTENSION_BY_MEDIA.get(ref.media_type)
        if extension is None:
            raise _menu_asset_missing(str(asset_id))
        return f"assets/{asset_id}.{extension}", data

    def _summary(self, record: MenuRecord, dishes: dict[UUID, ArchivedDish]) -> MenuSummaryView:
        icons = [
            dish.visuals.icon_16_asset_id
            for item in _ordered(record.items)
            if (dish := dishes.get(item.dish_id)) and dish.visuals.icon_16_asset_id
        ]
        return MenuSummaryView(
            menu_id=record.menu_id,
            menu_slug=record.menu_slug,
            title=record.title,
            subtitle=record.subtitle,
            author_name=record.author_name,
            effective_author_name=self._effective_author(record),
            template_id=record.template_id,
            layout_preset=record.layout_preset,
            page_count=record.page_count,
            item_count=len(record.items),
            origin=record.origin,
            icon_16_asset_ids=icons[:_COVER_ICON_LIMIT],
            updated_at=_iso(record.updated_at),
        )

    def _detail(self, record: MenuRecord, dishes: dict[UUID, ArchivedDish]) -> MenuDetailView:
        items: list[MenuItemView] = []
        for item in _ordered(record.items):
            dish = dishes.get(item.dish_id)
            price = effective_sell_price(item, dish.gameplay.sell_price) if dish else item.sell_price_override
            items.append(
                MenuItemView(
                    **item.model_dump(),
                    title=item.title_override or (dish.presentation.display_name if dish else ""),
                    blurb=item.blurb_override or (dish.presentation.description if dish else ""),
                    price_label=item.price_label_override
                    or (f"{price}{_DEFAULT_PRICE_SUFFIX}" if price is not None else ""),
                    effective_sell_price=price,
                    dish=_dish_view(dish) if dish else None,
                )
            )
        return MenuDetailView(
            menu_id=record.menu_id,
            menu_slug=record.menu_slug,
            title=record.title,
            subtitle=record.subtitle,
            author_name=record.author_name,
            effective_author_name=self._effective_author(record),
            template_id=record.template_id,
            layout_preset=record.layout_preset,
            page_count=record.page_count,
            items=items,
            default_author_name=self._workspace.author_name,
            origin=record.origin,
            imported_from_author=record.imported_from_author,
            created_at=_iso(record.created_at),
            updated_at=_iso(record.updated_at),
        )


# --- pure helpers --------------------------------------------------------------


def _fingerprint_assets(dish: ArchivedDish) -> list[UUID]:
    ids = (dish.visuals.icon_16_asset_id, _original_id(dish), dish.visuals.preview_asset_id)
    return [key for key in ids if key is not None]


def _content_digest(data: object) -> str:
    canonical = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _dish_fingerprint(dish: ArchivedDish, asset_bytes_map: dict[UUID, bytes]) -> str:
    def digest(key: UUID | None) -> str | None:
        return hashlib.sha256(asset_bytes_map[key]).hexdigest() if key is not None else None

    presentation = dish.presentation.model_dump(mode="json", exclude={"gus_comment"})
    presentation["tags"] = sorted(tag.strip() for tag in dish.presentation.tags)
    gameplay = dish.gameplay.model_dump(mode="json")
    gameplay["ingredients"].sort(key=lambda ingredient: ingredient["item_id"])
    return _content_digest({
        "presentation": presentation, "gameplay": gameplay,
        "icon": digest(dish.visuals.icon_16_asset_id), "original": digest(_original_id(dish)),
        "preview": digest(dish.visuals.preview_asset_id),
    })


def _menu_fingerprint(menu_record: MenuRecord, dish_fp_by_id: dict[UUID, str]) -> str:
    return _content_digest({
        "title": menu_record.title.strip(),
        "subtitle": menu_record.subtitle,
        "template": menu_record.template_id,
        "layout": menu_record.layout_preset,
        "pages": menu_record.page_count,
        "author": menu_record.author_name or menu_record.imported_from_author,
        "items": [
            {
                **item.model_dump(mode="json", exclude={"block_id", "dish_id", "order_index"}),
                "dish": dish_fp_by_id[item.dish_id],
            }
            for item in _ordered(menu_record.items)
        ],
    })


def _ordered(items: list[MenuItemBlock]) -> list[MenuItemBlock]:
    return sorted(items, key=lambda item: (item.page_index, item.order_index))


def _menu_dish(dish: ArchivedDish, block: MenuItemBlock) -> ArchivedDish:
    """The dish as this menu shows it: name, blurb and price edits applied."""
    presentation = dish.presentation.model_copy(
        update={
            "display_name": block.title_override or dish.presentation.display_name,
            "description": block.blurb_override or dish.presentation.description,
        }
    )
    gameplay = dish.gameplay.model_copy(
        update={"sell_price": effective_sell_price(block, dish.gameplay.sell_price)}
    )
    if presentation == dish.presentation and gameplay == dish.gameplay:
        return dish
    return ArchivedDish(
        schema_version=dish.schema_version,
        dish_id=dish.dish_id,
        archive_revision=dish.archive_revision,
        archived_at=dish.archived_at,
        presentation=presentation,
        gameplay=gameplay,
        visuals=dish.visuals,
        content_hash=compute_content_hash(presentation, gameplay, dish.visuals),
        internal_provenance=dish.internal_provenance,
        source_draft_id=dish.source_draft_id,
        source=dish.source,
        origin=dish.origin,
    )


def _iso(value: Any) -> str:
    return str(value.isoformat()).replace("+00:00", "Z")


def _default_title(count: int) -> str:
    return "鹈鹕镇新菜单" if count else "未命名菜单"


def _preset_for(count: int) -> MenuLayoutPreset:
    if count <= 2:
        return MenuLayoutPreset.TWO_HERO
    if count <= 4:
        return MenuLayoutPreset.FOUR_GRID
    return MenuLayoutPreset.SIX_COLUMNS


def _original_id(dish: ArchivedDish) -> UUID | None:
    return dish.source.original_image_asset_id if dish.source else None


def _starting_mode(dish: ArchivedDish) -> MenuImageDisplayMode:
    """Dishes join a menu as their pixel icon; photos are one click away."""
    if dish.visuals.icon_16_asset_id is not None:
        return MenuImageDisplayMode.PIXEL_ICON
    return _default_mode(dish)


def _default_mode(dish: ArchivedDish) -> MenuImageDisplayMode:
    if dish.visuals.preview_asset_id is not None:
        return MenuImageDisplayMode.PREVIEW
    if _original_id(dish) is not None:
        return MenuImageDisplayMode.ORIGINAL
    return MenuImageDisplayMode.PIXEL_ICON


def _fit_mode(mode: MenuImageDisplayMode, dish: ArchivedDish | None) -> MenuImageDisplayMode:
    """A two-picture dish cannot show a preview: fall back to the photo or icon."""
    if dish is None or mode is MenuImageDisplayMode.NONE:
        return mode
    if mode is MenuImageDisplayMode.PREVIEW and dish.visuals.preview_asset_id is None:
        return _default_mode(dish)
    if mode is MenuImageDisplayMode.ORIGINAL and _original_id(dish) is None:
        return MenuImageDisplayMode.PIXEL_ICON
    return mode


def _dish_view(dish: ArchivedDish) -> MenuDishView:
    return MenuDishView(
        dish_id=dish.dish_id,
        display_name=dish.presentation.display_name,
        category_label=dish.presentation.category_label,
        description=dish.presentation.description,
        sell_price=dish.gameplay.sell_price,
        is_drink=dish.gameplay.is_drink,
        original_image_asset_id=_original_id(dish),
        preview_asset_id=dish.visuals.preview_asset_id,
        icon_16_asset_id=dish.visuals.icon_16_asset_id,
    )


def _dish_asset_kinds(dish: ArchivedDish) -> list[tuple[UUID, AssetKind]]:
    visuals = dish.visuals
    pairs: list[tuple[UUID | None, AssetKind]] = [
        (_original_id(dish), AssetKind.ORIGINAL_IMAGE),
        (visuals.generated_art_asset_id, AssetKind.GENERATED_ART),
        # The game icon wins when one picture doubles as icon source, so the
        # exact 16x16 check can never be skipped by sharing an asset id.
        (visuals.icon_16_asset_id, AssetKind.ICON_16),
        (visuals.preview_asset_id, AssetKind.PREVIEW),
        (visuals.icon_source_asset_id, AssetKind.ICON_SOURCE),
    ]
    seen: set[UUID] = set()
    result: list[tuple[UUID, AssetKind]] = []
    for asset_id, kind in pairs:
        if asset_id is not None and asset_id not in seen:
            seen.add(asset_id)
            result.append((asset_id, kind))
    return result


def _dish_asset_ids(dish: ArchivedDish) -> list[UUID]:
    return [asset_id for asset_id, _kind in _dish_asset_kinds(dish)]


def _json_bytes(payload: object) -> bytes:
    return (json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")


def _deterministic_zip(files: dict[str, bytes]) -> bytes:
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name in sorted(files):
            info = zipfile.ZipInfo(name, date_time=_ZIP_EPOCH)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            info.create_system = 0
            archive.writestr(info, files[name])
    return output.getvalue()


def _is_safe_member(name: str) -> bool:
    if not name or name.startswith(("/", "\\")) or "\\" in name or ":" in name:
        return False
    parts = name.split("/")
    return all(part not in ("", ".", "..") for part in parts)


def _read_package(data: bytes) -> dict[str, bytes]:
    if not data:
        raise _package_invalid("the package is empty")
    if len(data) > MAX_PACKAGE_BYTES:
        raise _package_too_large()
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except (zipfile.BadZipFile, OSError, ValueError) as exc:
        raise _package_invalid("the file is not a .ptsmenu package") from exc
    with archive:
        infos = archive.infolist()
        if len(infos) > MAX_PACKAGE_ENTRIES:
            raise _package_too_large()
        for info in infos:
            if not _is_safe_member(info.filename) or info.is_dir():
                raise _package_unsafe(info.filename)
            if info.filename not in (MANIFEST_NAME, DISHES_NAME, CHECKSUMS_NAME) and not _ASSET_NAME.fullmatch(
                info.filename
            ):
                raise _package_unsafe(info.filename)
        if len({info.filename for info in infos}) != len(infos):
            raise _package_invalid("the package repeats an entry")
        if sum(info.file_size for info in infos) > MAX_UNPACKED_BYTES:
            raise _package_too_large()
        entries: dict[str, bytes] = {}
        unpacked = 0
        for info in infos:
            try:
                with archive.open(info) as handle:
                    # Never trust the declared size: read at most one byte more.
                    payload = handle.read(info.file_size + 1)
            except (zipfile.BadZipFile, OSError, ValueError, RuntimeError) as exc:
                raise _package_invalid("a package entry cannot be read") from exc
            if len(payload) != info.file_size:
                raise _package_invalid("a package entry has a wrong size")
            unpacked += len(payload)
            if unpacked > MAX_UNPACKED_BYTES:
                raise _package_too_large()
            entries[info.filename] = payload
    _verify_checksums(entries)
    return entries


def _verify_checksums(entries: dict[str, bytes]) -> None:
    payload = _load_json_entry(entries, CHECKSUMS_NAME)
    files = payload.get("files") if isinstance(payload, dict) else None
    if not isinstance(files, dict) or payload.get("algorithm") != "sha256":
        raise _package_invalid("checksums.json is malformed")
    covered = set(entries) - {CHECKSUMS_NAME}
    if set(files) != covered:
        raise _checksum_mismatch()
    for name in covered:
        expected = files[name]
        if not isinstance(expected, str) or hashlib.sha256(entries[name]).hexdigest() != expected:
            raise _checksum_mismatch()


def _load_json_entry(entries: dict[str, bytes], name: str) -> Any:
    raw = entries.get(name)
    if raw is None:
        raise _package_invalid(f"{name} is missing")
    try:
        return json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise _package_invalid(f"{name} is not valid JSON") from exc


def _sanitize_image(data: bytes, kind: AssetKind) -> tuple[bytes, AssetKind, MediaType, int, int]:
    """Decode and re-encode a packaged picture, dropping metadata."""
    try:
        normalized = normalize_upload(data)
    except AppError as exc:
        raise _package_invalid("a dish picture is not a valid image") from exc
    if kind is AssetKind.ICON_16 and (
        (normalized.width, normalized.height) != (16, 16) or normalized.mode != "RGBA"
    ):
        raise _package_invalid("a pixel icon is not an exact 16x16 RGBA PNG")
    return normalized.data, kind, normalized.media_type, normalized.width, normalized.height


def _imported_dish(dish: ArchivedDish, asset_map: dict[UUID, UUID], now: Any) -> ArchivedDish:
    def remap(asset_id: UUID | None) -> UUID | None:
        return asset_map[asset_id] if asset_id is not None else None

    visuals_payload = dish.visuals.model_dump(by_alias=False)
    visuals_payload.update(
        generated_art_asset_id=remap(dish.visuals.generated_art_asset_id),
        preview_asset_id=remap(dish.visuals.preview_asset_id),
        icon_source_asset_id=remap(dish.visuals.icon_source_asset_id),
        icon_16_asset_id=remap(dish.visuals.icon_16_asset_id),
    )
    visuals = VisualSpec.model_validate(visuals_payload)
    content_hash = compute_content_hash(dish.presentation, dish.gameplay, visuals)
    original = _original_id(dish)
    language = dish.source.language if dish.source else Language.ZH_CN
    return ArchivedDish(
        schema_version=dish.schema_version,
        dish_id=uuid4(),
        archive_revision=1,
        archived_at=now,
        presentation=dish.presentation,
        gameplay=dish.gameplay,
        visuals=visuals,
        content_hash=content_hash,
        internal_provenance=dish.internal_provenance,
        source_draft_id=uuid4(),
        # Tech Pack T4D: a pixel-icon-only dish keeps a source without a photo.
        source=ArchiveSource(
            original_image_asset_id=asset_map[original] if original is not None else None,
            language=language,
        ),
        origin="IMPORTED",
    )


def _author(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    # Keep the zero-width joiner: emoji such as a cook are built with it.
    cleaned = "".join(ch for ch in value if ch.isprintable() or ch == "\u200d").strip()
    return cleaned[:60] or None


# --- errors --------------------------------------------------------------------


def _error(code: str, message: str, status: int, details: dict[str, Any] | None = None) -> AppError:
    return AppError(code=code, message=message, http_status=status, details=details or {}, retryable=False)


def _menu_not_found() -> AppError:
    return _error("PTS_MENU_NOT_FOUND", "菜单不存在。", 404)


def _menu_invalid(field: str, reason: str) -> AppError:
    return _error("PTS_MENU_INVALID", "菜单内容不合法。", 422, {"field": field, "reason": reason})


def _menu_dishes_missing(dish_ids: list[str]) -> AppError:
    return _error("PTS_MENU_DISH_NOT_FOUND", "菜单里有菜品已不在收集品中。", 422, {"dishIds": dish_ids})


def _menu_empty() -> AppError:
    return _error("PTS_MENU_EMPTY", "菜单里还没有菜品。", 422)


def _menu_asset_missing(asset_id: str) -> AppError:
    return _error("PTS_MENU_ASSET_MISSING", "菜品图片缺失，无法导出分享包。", 422, {"assetId": asset_id})


def _package_too_large() -> AppError:
    return _error(
        "PTS_MENU_PACKAGE_TOO_LARGE",
        "菜单分享包过大（单包上限 30 MB）。",
        422,
        {"maxBytes": MAX_PACKAGE_BYTES},
    )


def _package_invalid(reason: str) -> AppError:
    return _error("PTS_MENU_PACKAGE_INVALID", "这不是有效的菜单分享包。", 422, {"reason": reason})


def _package_unsafe(name: str) -> AppError:
    return _error(
        "PTS_MENU_PACKAGE_UNSAFE_PATH",
        "菜单分享包含有不安全的文件路径，已拒绝导入。",
        422,
        {"entry": name[:200]},
    )


def _checksum_mismatch() -> AppError:
    return _error("PTS_MENU_PACKAGE_CHECKSUM_MISMATCH", "菜单分享包已损坏或被篡改，已拒绝导入。", 422)


def _package_gameplay_invalid(dish_name: str, codes: list[str]) -> AppError:
    return _error(
        "PTS_MENU_PACKAGE_GAMEPLAY_INVALID",
        "菜单分享包里有菜品的游戏数值不合法，已拒绝导入。",
        422,
        {"dishName": dish_name[:60], "issueCodes": codes[:10]},
    )


def _templates_unavailable() -> AppError:
    return _error("PTS_MENU_TEMPLATES_UNAVAILABLE", "菜单纸张模板不可用，请重新安装应用后再试。", 503)


def _template_asset_not_found() -> AppError:
    return _error("PTS_MENU_TEMPLATE_NOT_FOUND", "菜单纸张模板不存在。", 404)
