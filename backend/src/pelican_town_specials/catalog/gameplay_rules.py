"""Gameplay validation layered on top of the frozen domain models."""

from __future__ import annotations

from dataclasses import dataclass

from pelican_town_specials.domain.common import utc_now
from pelican_town_specials.domain.dish import GameplaySpec
from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.domain.validation import (
    ValidationIssue,
    ValidationReport,
    ValidationSeverity,
)

from .repository import VanillaCatalog

GAMEPLAY_VALIDATOR_VERSION = "t3-gameplay-rules-v2"
GAMEPLAY_SOURCE_VERSION = "stardew-1.6"

# Hard gameplay bounds (ERROR): values outside them break the in-game
# experience, so they block archiving and export.
SELL_PRICE_MIN = 1
SELL_PRICE_MAX = 50_000
EDIBILITY_MIN = 0
EDIBILITY_MAX = 500
BUFF_DURATION_MIN_MINUTES = 10
BUFF_DURATION_MAX_MINUTES = 1440
BUFF_DURATION_STEP_MINUTES = 10
# Stardew's cooking menu overflows past five ingredient kinds; enforced for
# user-authored (blueprint) recipes. Ask Gus keeps its existing 1..8 range.
BLUEPRINT_MAX_INGREDIENT_KINDS = 5
_SKILL_ATTRIBUTE_MAX = 10
BUFF_ATTRIBUTE_BOUNDS: dict[str, tuple[str, int, int]] = {
    "farming_level": ("farmingLevel", 0, _SKILL_ATTRIBUTE_MAX),
    "fishing_level": ("fishingLevel", 0, _SKILL_ATTRIBUTE_MAX),
    "mining_level": ("miningLevel", 0, _SKILL_ATTRIBUTE_MAX),
    "foraging_level": ("foragingLevel", 0, _SKILL_ATTRIBUTE_MAX),
    "combat_level": ("combatLevel", 0, _SKILL_ATTRIBUTE_MAX),
    "luck_level": ("luckLevel", 0, _SKILL_ATTRIBUTE_MAX),
    "attack": ("attack", 0, _SKILL_ATTRIBUTE_MAX),
    "defense": ("defense", 0, _SKILL_ATTRIBUTE_MAX),
    "immunity": ("immunity", 0, _SKILL_ATTRIBUTE_MAX),
    "speed": ("speed", 0, _SKILL_ATTRIBUTE_MAX),
    "max_stamina": ("maxStamina", 0, 200),
    "magnetic_radius": ("magneticRadius", 0, 256),
}
_REFERENCE_BUFF_DURATION_MINUTES = 10
_REFERENCE_BUFF_DURATION_MAX_MINUTES = 600
_BUFF_REFERENCE_SOURCE = "Stardew 1.6 gameplay reference"
_BUFF_REFERENCE_VERSION = "stardew-1.6-gameplay-reference-v1"


@dataclass(frozen=True, slots=True)
class GameplayRuleSet:
    """Immutable, versioned soft-rule configuration for one catalog."""

    version: str
    catalog_version: str
    source_version: str
    observed_edibility_min: int
    observed_edibility_max: int
    observed_sell_price_min: int
    observed_sell_price_max: int
    buff_duration_min: int
    buff_duration_max: int
    buff_reference_source: str = _BUFF_REFERENCE_SOURCE
    buff_reference_version: str = _BUFF_REFERENCE_VERSION

    @classmethod
    def from_catalog(cls, catalog: VanillaCatalog) -> GameplayRuleSet:
        usable_items = [item for item in catalog.items if item.usable_as_ingredient]
        edibilities = [
            item.edibility for item in usable_items if item.edibility is not None
        ]
        sell_prices = [
            item.sell_price for item in usable_items if item.sell_price is not None
        ]
        if not edibilities or not sell_prices:
            raise ValueError("catalog has no usable item ranges for gameplay rules")
        return cls(
            version=GAMEPLAY_VALIDATOR_VERSION,
            catalog_version=catalog.version,
            source_version=GAMEPLAY_SOURCE_VERSION,
            observed_edibility_min=min(edibilities),
            observed_edibility_max=max(edibilities),
            observed_sell_price_min=min(sell_prices),
            observed_sell_price_max=max(sell_prices),
            buff_duration_min=_REFERENCE_BUFF_DURATION_MINUTES,
            buff_duration_max=_REFERENCE_BUFF_DURATION_MAX_MINUTES,
        )


def validate_gameplay(
    spec: GameplaySpec,
    catalog: VanillaCatalog,
    *,
    rules: GameplayRuleSet | None = None,
    max_ingredient_kinds: int | None = None,
) -> ValidationReport:
    """Validate catalog membership and gameplay facts without rebuilding the domain model.

    ``max_ingredient_kinds`` adds the authoring limit on distinct ingredients
    (blueprint drafts pass :data:`BLUEPRINT_MAX_INGREDIENT_KINDS`).
    """

    selected_rules = rules or GameplayRuleSet.from_catalog(catalog)
    issues: list[ValidationIssue] = []

    if selected_rules.catalog_version != catalog.version:
        issues.append(
            _issue(
                code="PTS_VALIDATION_CATALOG_VERSION_MISMATCH",
                severity=ValidationSeverity.ERROR,
                path="catalog",
                message="Gameplay rules and catalog versions do not match.",
                details={
                    "catalogVersion": catalog.version,
                    "rulesCatalogVersion": selected_rules.catalog_version,
                },
            )
        )
        return _report(issues)

    for index, ingredient in enumerate(spec.ingredients):
        path = f"ingredients[{index}].itemId"
        try:
            item = catalog.require(ingredient.item_id)
        except AppError as exc:
            if exc.code == "PTS_VALIDATION_INGREDIENT_ID_UNKNOWN":
                issues.append(
                    _issue(
                        code="PTS_VALIDATION_INGREDIENT_ID_UNKNOWN",
                        severity=ValidationSeverity.ERROR,
                        path=path,
                        message="Ingredient ID is not present in the vanilla catalog.",
                    )
                )
                continue
            raise

        if ingredient.catalog_version != catalog.version:
            issues.append(
                _issue(
                    code="PTS_VALIDATION_INGREDIENT_CATALOG_VERSION_MISMATCH",
                    severity=ValidationSeverity.ERROR,
                    path=f"ingredients[{index}].catalogVersion",
                    message="Ingredient catalog version does not match the active catalog.",
                )
            )
        if item.is_category:
            issues.append(
                _issue(
                    code="PTS_VALIDATION_INGREDIENT_CATEGORY",
                    severity=ValidationSeverity.ERROR,
                    path=path,
                    message="Catalog category entries cannot be used as ingredients.",
                )
            )
        elif not item.usable_as_ingredient:
            issues.append(
                _issue(
                    code="PTS_VALIDATION_INGREDIENT_NOT_USABLE",
                    severity=ValidationSeverity.ERROR,
                    path=path,
                    message="Catalog entry is not usable as an ingredient.",
                )
            )

    if max_ingredient_kinds is not None and not (
        1 <= len(spec.ingredients) <= max_ingredient_kinds
    ):
        issues.append(
            _issue(
                code="PTS_VALIDATION_INGREDIENT_COUNT_OUT_OF_BOUNDS",
                severity=ValidationSeverity.ERROR,
                path="ingredients",
                message="Recipes must use between 1 and 5 ingredient kinds.",
                details={
                    "actual": len(spec.ingredients),
                    "min": 1,
                    "max": max_ingredient_kinds,
                },
            )
        )

    _validate_recovery(spec, selected_rules, issues)
    _validate_hard_bounds(spec, issues)
    _append_soft_warnings(spec, selected_rules, issues)
    return _report(issues)


def _validate_hard_bounds(spec: GameplaySpec, issues: list[ValidationIssue]) -> None:
    if not SELL_PRICE_MIN <= spec.sell_price <= SELL_PRICE_MAX:
        issues.append(
            _issue(
                code="PTS_VALIDATION_SELL_PRICE_OUT_OF_BOUNDS",
                severity=ValidationSeverity.ERROR,
                path="sellPrice",
                message="Sell price must be between 1 and 50000.",
                details={
                    "actual": spec.sell_price,
                    "min": SELL_PRICE_MIN,
                    "max": SELL_PRICE_MAX,
                },
            )
        )
    edibility = spec.recovery.edibility
    if not EDIBILITY_MIN <= edibility <= EDIBILITY_MAX:
        issues.append(
            _issue(
                code="PTS_VALIDATION_EDIBILITY_OUT_OF_BOUNDS",
                severity=ValidationSeverity.ERROR,
                path="recovery.edibility",
                message="Edibility must be between 0 and 500.",
                details={"actual": edibility, "min": EDIBILITY_MIN, "max": EDIBILITY_MAX},
            )
        )
    buff = spec.buff
    if buff is None:
        return
    duration = buff.duration_minutes
    if (
        not BUFF_DURATION_MIN_MINUTES <= duration <= BUFF_DURATION_MAX_MINUTES
        or duration % BUFF_DURATION_STEP_MINUTES != 0
    ):
        issues.append(
            _issue(
                code="PTS_VALIDATION_BUFF_DURATION_INVALID",
                severity=ValidationSeverity.ERROR,
                path="buff.durationMinutes",
                message="Buff duration must be 10 to 1440 minutes in steps of 10.",
                details={
                    "actual": duration,
                    "min": BUFF_DURATION_MIN_MINUTES,
                    "max": BUFF_DURATION_MAX_MINUTES,
                    "step": BUFF_DURATION_STEP_MINUTES,
                },
            )
        )
    for field_name, (alias, minimum, maximum) in BUFF_ATTRIBUTE_BOUNDS.items():
        value = getattr(buff.attributes, field_name)
        if not minimum <= value <= maximum:
            issues.append(
                _issue(
                    code="PTS_VALIDATION_BUFF_ATTRIBUTE_OUT_OF_BOUNDS",
                    severity=ValidationSeverity.ERROR,
                    path=f"buff.attributes.{alias}",
                    message="Buff attribute is outside the supported range.",
                    details={"actual": value, "min": minimum, "max": maximum},
                )
            )


def _validate_recovery(
    spec: GameplaySpec,
    rules: GameplayRuleSet,
    issues: list[ValidationIssue],
) -> None:
    if spec.recovery.calculation_version != rules.source_version:
        issues.append(
            _issue(
                code="PTS_VALIDATION_RECOVERY_CALCULATION_VERSION_MISMATCH",
                severity=ValidationSeverity.ERROR,
                path="recovery.calculationVersion",
                message="Recovery calculation version is not supported by the rules.",
                details={
                    "expectedVersion": rules.source_version,
                    "actualVersion": spec.recovery.calculation_version,
                },
            )
        )


def _append_soft_warnings(
    spec: GameplaySpec,
    rules: GameplayRuleSet,
    issues: list[ValidationIssue],
) -> None:
    recovery = spec.recovery
    edibility_in_bounds = EDIBILITY_MIN <= recovery.edibility <= EDIBILITY_MAX
    if edibility_in_bounds and not (
        rules.observed_edibility_min <= recovery.edibility <= rules.observed_edibility_max
    ):
        issues.append(
            _issue(
                code="PTS_VALIDATION_GAMEPLAY_EDIBILITY_OUTSIDE_OBSERVED_RANGE",
                severity=ValidationSeverity.WARNING,
                path="recovery.edibility",
                message="Recovery edibility is outside the observed vanilla range.",
                details={
                    "actual": recovery.edibility,
                    "observedMin": rules.observed_edibility_min,
                    "observedMax": rules.observed_edibility_max,
                    "catalogVersion": rules.catalog_version,
                    "sourceVersion": rules.source_version,
                },
            )
        )

    sell_price_in_bounds = SELL_PRICE_MIN <= spec.sell_price <= SELL_PRICE_MAX
    if sell_price_in_bounds and not (
        rules.observed_sell_price_min <= spec.sell_price <= rules.observed_sell_price_max
    ):
        issues.append(
            _issue(
                code="PTS_VALIDATION_GAMEPLAY_SELL_PRICE_OUTSIDE_OBSERVED_RANGE",
                severity=ValidationSeverity.WARNING,
                path="sellPrice",
                message="Sell price is outside the observed vanilla range.",
                details={
                    "actual": spec.sell_price,
                    "observedMin": rules.observed_sell_price_min,
                    "observedMax": rules.observed_sell_price_max,
                    "catalogVersion": rules.catalog_version,
                    "sourceVersion": rules.source_version,
                },
            )
        )

    if (
        spec.buff is not None
        and BUFF_DURATION_MIN_MINUTES <= spec.buff.duration_minutes <= BUFF_DURATION_MAX_MINUTES
        and not rules.buff_duration_min <= spec.buff.duration_minutes <= rules.buff_duration_max
    ):
        issues.append(
            _issue(
                code="PTS_VALIDATION_BUFF_DURATION_OUTSIDE_REFERENCE_RANGE",
                severity=ValidationSeverity.WARNING,
                path="buff.durationMinutes",
                message="Buff duration is outside the versioned reference range.",
                details={
                    "actual": spec.buff.duration_minutes,
                    "referenceMin": rules.buff_duration_min,
                    "referenceMax": rules.buff_duration_max,
                    "referenceSource": rules.buff_reference_source,
                    "referenceVersion": rules.buff_reference_version,
                },
            )
        )


def _issue(
    *,
    code: str,
    severity: ValidationSeverity,
    path: str,
    message: str,
    details: dict[str, str | int | float | bool | None] | None = None,
) -> ValidationIssue:
    return ValidationIssue(
        code=code,
        severity=severity,
        path=path,
        message=message,
        details=details or {},
    )


def _report(issues: list[ValidationIssue]) -> ValidationReport:
    return ValidationReport(
        valid=not any(issue.severity is ValidationSeverity.ERROR for issue in issues),
        issues=issues,
        validated_at=utc_now(),
        validator_version=GAMEPLAY_VALIDATOR_VERSION,
    )
