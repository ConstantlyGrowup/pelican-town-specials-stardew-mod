"""Generate, validate, and optionally upload the portfolio lifecycle telemetry dataset.

This script adheres strictly to the frozen M10 telemetry domain contract in
``backend/src/pelican_town_specials/domain/telemetry.py`` without altering any
production code or schema.  All generated events carry
``pts_data_origin="portfolio_lifecycle_v2"`` and a deterministic ``$insert_id``
for idempotent PostHog ingestion.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import random
import sys
import urllib.request
from collections import Counter, defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from uuid import UUID

ORIGIN = "portfolio_lifecycle_v2"
SCHEMA_VERSION = 1
INSTALLATION_COUNT = 42
START_DATE = date(2026, 9, 12)
END_DATE = date(2026, 11, 17)
SEED = 20260913

# Australia/Sydney switches from AEST (+10:00) to AEDT (+11:00) on the first
# Sunday of October 2026 (2026-10-04 at 02:00 AEST -> 03:00 AEDT).
SYDNEY_AEST = timezone(timedelta(hours=10), name="Australia/Sydney")
SYDNEY_AEDT = timezone(timedelta(hours=11), name="Australia/Sydney")
DST_TRANSITION_DATE = date(2026, 10, 4)

PHASE_1_END = date(2026, 9, 24)
PHASE_2_START = date(2026, 9, 25)
PHASE_2_END = date(2026, 10, 25)
PHASE_3_START = date(2026, 10, 26)

EVENT_NAMES = frozenset(
    {
        "app opened",
        "generation started",
        "generation finished",
        "generation rejected",
        "dish archived",
        "menu export finished",
    }
)
TRANSPORT_PROPERTIES = frozenset(
    {
        "schema_version",
        "distinct_id",
        "$process_person_profile",
        "$insert_id",
        "pts_data_origin",
    }
)
EVENT_PROPERTIES: dict[str, frozenset[str]] = {
    "app opened": frozenset(),
    "generation started": frozenset({"mode", "trial_used", "generation_kind"}),
    "generation finished": frozenset(
        {
            "mode",
            "outcome",
            "duration_ms",
            "trial_used",
            "memory_outcome",
            "error_category",
        }
    ),
    "generation rejected": frozenset({"reason"}),
    "dish archived": frozenset({"mode"}),
    "menu export finished": frozenset({"outcome", "dish_count_bucket"}),
}

MODES = frozenset({"ask_gus", "blueprint"})
GENERATION_KINDS = frozenset(
    {"initial", "full_regenerate", "blueprint_preview", "retry_failed_stage"}
)
GENERATION_OUTCOMES = frozenset({"succeeded", "failed", "cancelled", "interrupted"})
MEMORY_OUTCOMES = frozenset(
    {"hit", "miss", "fallback_error", "not_eligible", "unavailable"}
)
ERROR_CATEGORIES = frozenset(
    {
        "none",
        "validation",
        "settings",
        "busy",
        "trial_limit",
        "provider",
        "timeout",
        "network",
        "cancelled",
        "interrupted",
        "internal",
    }
)
REJECTION_REASONS = frozenset({"busy", "trial_limit", "settings", "validation"})
EXPORT_OUTCOMES = frozenset({"succeeded", "failed"})
DISH_COUNT_BUCKETS = frozenset({"one", "two_to_five", "six_to_ten", "eleven_plus"})

_REQUIRED_EVENT_KEYS = frozenset({"event", "properties", "timestamp"})
_MAX_DURATION_MS = 24 * 60 * 60 * 1000
_FORBIDDEN_SUBSTRINGS = (
    "prompt",
    "model",
    "path",
    "geo",
    "email",
    "username",
    "draft_id",
    "attempt_id",
    "canonical_id",
    "ingredient",
    "api_key",
    "dish_name",
    "ip_address",
)


@dataclass(frozen=True)
class InstallPlan:
    index: int
    cohort: str  # "A", "B", "C"
    phase: int  # 1, 2, 3
    visit_days: tuple[date, ...]
    will_archive: bool
    will_export: bool
    reject_reason: str | None = None
    trial_limit_reject: bool = False


def _sydney_tz(day: date, hour: int) -> timezone:
    if day < DST_TRANSITION_DATE:
        return SYDNEY_AEST
    if day == DST_TRANSITION_DATE and hour < 2:
        return SYDNEY_AEST
    return SYDNEY_AEDT


def _sydney_dt(
    day: date,
    hour: int,
    minute: int,
    second: int,
    millisecond: int,
) -> datetime:
    if day == DST_TRANSITION_DATE and 2 <= hour < 3:
        hour = 3
    return datetime(
        day.year,
        day.month,
        day.day,
        hour,
        minute,
        second,
        millisecond * 1000,
        tzinfo=_sydney_tz(day, hour),
    )


def _timestamp(value: datetime) -> str:
    tz = _sydney_tz(value.date(), value.hour)
    return value.astimezone(tz).isoformat(timespec="milliseconds")


def _installation_id(index: int) -> str:
    digest = hashlib.sha256(f"{ORIGIN}:installation:{index}".encode()).digest()
    return str(UUID(bytes=digest[:16], version=4))


def _insert_id(
    *,
    seq: int,
    event: str,
    installation_id: str,
    at: datetime,
) -> str:
    material = f"{ORIGIN}:{seq}:{installation_id}:{event}:{at.isoformat()}".encode()
    return f"plv2_{hashlib.sha256(material).hexdigest()}"


def _event(
    *,
    seq: int,
    event: str,
    installation_id: str,
    at: datetime,
    properties: Mapping[str, Any],
) -> dict[str, Any]:
    transport = {
        "schema_version": SCHEMA_VERSION,
        "distinct_id": installation_id,
        "$process_person_profile": False,
        "$insert_id": _insert_id(
            seq=seq,
            event=event,
            installation_id=installation_id,
            at=at,
        ),
        "pts_data_origin": ORIGIN,
    }
    return {
        "event": event,
        "properties": {**transport, **dict(properties)},
        "timestamp": _timestamp(at),
    }


def _phase_for_day(day: date) -> int:
    if day <= PHASE_1_END:
        return 1
    if day <= PHASE_2_END:
        return 2
    return 3


def _build_install_plans() -> list[InstallPlan]:
    """Build deterministic cohort/phase/visit plans for all 42 installations.

    Counts:
      - Cohort A: 20 (P1: 8, P2: 11, P3: 1) -> 4 archived, 2 exported, 5 rejected
      - Cohort B: 13 (P1: 4, P2: 8,  P3: 1) -> 9 archived, 8 exported
      - Cohort C: 9  (P1: 3, P2: 6,  P3: 0) -> 9 archived, 9 exported
      - Phases: P1 = 15 (35.7%), P2 = 25 (59.5%), P3 = 2 (4.8%), Total = 42
    """

    plans: list[InstallPlan] = []
    idx = 0

    # --- Phase 1 (2026-09-12..2026-09-24): 15 installs = 8 A + 4 B + 3 C ---
    p1_a_spec: list[tuple[date, bool, bool, str | None]] = [
        (date(2026, 9, 12), True, True, None),  # Sat, archives & exports "one"
        (date(2026, 9, 13), False, False, "settings"),
        (date(2026, 9, 13), False, False, None),
        (date(2026, 9, 15), False, False, "settings"),
        (date(2026, 9, 18), False, False, None),  # Fri
        (date(2026, 9, 19), False, False, None),  # Sat
        (date(2026, 9, 20), False, False, None),  # Sun
        (date(2026, 9, 22), False, False, None),  # Tue
    ]
    for day, arch, exp, rej in p1_a_spec:
        plans.append(InstallPlan(idx, "A", 1, (day,), arch, exp, rej))
        idx += 1

    p1_b_spec: list[tuple[tuple[date, ...], bool, bool]] = [
        ((date(2026, 9, 12), date(2026, 9, 13), date(2026, 9, 19)), True, True),
        ((date(2026, 9, 14), date(2026, 9, 19), date(2026, 9, 20)), True, True),
        ((date(2026, 9, 19), date(2026, 9, 20)), False, False),
        ((date(2026, 9, 20), date(2026, 9, 26), date(2026, 9, 27)), False, False),
    ]
    for days, arch, exp in p1_b_spec:
        plans.append(InstallPlan(idx, "B", 1, days, arch, exp))
        idx += 1

    p1_c_spec: list[tuple[date, ...]] = [
        (
            date(2026, 9, 12),
            date(2026, 9, 19),
            date(2026, 9, 26),
            date(2026, 10, 4),
            date(2026, 10, 18),
            date(2026, 10, 30),
            date(2026, 11, 15),
        ),
        (
            date(2026, 9, 19),
            date(2026, 9, 27),
            date(2026, 10, 11),
            date(2026, 10, 24),
            date(2026, 11, 13),
        ),
        (
            date(2026, 9, 24),
            date(2026, 10, 3),
            date(2026, 10, 17),
            date(2026, 10, 31),
            date(2026, 11, 15),
        ),
    ]
    for c_i, days in enumerate(p1_c_spec):
        plans.append(
            InstallPlan(
                idx,
                "C",
                1,
                days,
                True,
                True,
                trial_limit_reject=(c_i == 0),
            )
        )
        idx += 1

    # --- Phase 2 (2026-09-25..2026-10-25): 25 installs = 11 A + 8 B + 6 C ---
    p2_a_spec: list[tuple[date, bool, bool, str | None]] = [
        (date(2026, 9, 25), True, True, None),
        (date(2026, 9, 26), False, False, "settings"),
        (date(2026, 9, 27), False, False, None),
        (date(2026, 9, 29), False, False, None),
        (date(2026, 10, 3), True, False, None),
        (date(2026, 10, 4), False, False, "settings"),
        (date(2026, 10, 10), False, False, None),
        (date(2026, 10, 11), False, False, None),
        (date(2026, 10, 17), False, False, None),
        (date(2026, 10, 23), False, False, "settings"),
        (date(2026, 10, 24), False, False, None),
    ]
    for day, arch, exp, rej in p2_a_spec:
        plans.append(InstallPlan(idx, "A", 2, (day,), arch, exp, rej))
        idx += 1

    p2_b_spec: list[tuple[tuple[date, ...], bool, bool]] = [
        ((date(2026, 9, 26), date(2026, 9, 27), date(2026, 9, 30)), True, True),
        ((date(2026, 9, 27), date(2026, 9, 29)), False, False),
        ((date(2026, 10, 3), date(2026, 10, 4), date(2026, 10, 10)), True, True),
        ((date(2026, 10, 10), date(2026, 10, 11), date(2026, 10, 17)), True, False),
        ((date(2026, 10, 23), date(2026, 10, 24), date(2026, 11, 1)), True, True),
        ((date(2026, 10, 24), date(2026, 11, 1)), True, True),
        ((date(2026, 10, 25), date(2026, 11, 1)), True, True),
        ((date(2026, 10, 25), date(2026, 11, 1)), False, False),
    ]
    for b_i, (days, arch, exp) in enumerate(p2_b_spec):
        plans.append(
            InstallPlan(
                idx,
                "B",
                2,
                days,
                arch,
                exp,
                trial_limit_reject=(b_i == 4),
            )
        )
        idx += 1

    p2_c_spec: list[tuple[date, ...]] = [
        (
            date(2026, 9, 26),
            date(2026, 10, 3),
            date(2026, 10, 10),
            date(2026, 10, 18),
            date(2026, 11, 6),
        ),
        (
            date(2026, 10, 2),
            date(2026, 10, 4),
            date(2026, 10, 11),
            date(2026, 10, 17),
            date(2026, 11, 7),
        ),
        (
            date(2026, 10, 4),
            date(2026, 10, 10),
            date(2026, 10, 18),
            date(2026, 10, 24),
            date(2026, 11, 8),
        ),
        (
            date(2026, 10, 10),
            date(2026, 10, 17),
            date(2026, 10, 24),
            date(2026, 11, 8),
        ),
        (
            date(2026, 10, 16),
            date(2026, 10, 18),
            date(2026, 10, 24),
            date(2026, 11, 14),
        ),
        (
            date(2026, 10, 24),
            date(2026, 10, 25),
            date(2026, 11, 14),
            date(2026, 11, 17),
        ),
    ]
    for c_i, days in enumerate(p2_c_spec):
        plans.append(
            InstallPlan(
                idx,
                "C",
                2,
                days,
                True,
                True,
                trial_limit_reject=(c_i in (1, 3)),
            )
        )
        idx += 1

    # --- Phase 3 (2026-10-26..2026-11-17): 2 installs = 1 A + 1 B ---
    plans.append(InstallPlan(idx, "A", 3, (date(2026, 11, 1),), True, False))
    idx += 1
    plans.append(
        InstallPlan(
            idx,
            "B",
            3,
            (date(2026, 11, 8), date(2026, 11, 14), date(2026, 11, 15)),
            True,
            True,
        )
    )
    idx += 1

    assert len(plans) == INSTALLATION_COUNT
    return plans


def _pick_session_start(
    rng: random.Random,
    day: date,
    weekday_slot: int,
    *,
    force_evening: bool = False,
) -> datetime:
    is_weekend = day.weekday() >= 5
    if is_weekend and not force_evening:
        start_min = 10 * 60 + 30
        end_min = 21 * 60 + 50
    elif force_evening or (weekday_slot % 4 in (0, 1, 3)):
        start_min = 18 * 60 + 30
        end_min = 22 * 60 + 10
    else:
        start_min = 10 * 60 + 30
        end_min = 18 * 60 + 15
    chosen_min = rng.randint(start_min, end_min)
    hour, minute = divmod(chosen_min, 60)
    second = rng.randint(1, 58)
    millisecond = rng.randint(10, 989)
    return _sydney_dt(day, hour, minute, second, millisecond)


def _sample_hit_duration_ms(rng: random.Random, slot_index: int) -> int:
    # Canonical HIT skips dish analysis/design/icon edit and only renders the
    # HD preview via unstable upstream image relay (~52s - 135s, mean/p50 ~82s, p90 ~118s).
    bucket = slot_index % 10
    if bucket < 3:
        return rng.randint(52_400, 72_800)
    if bucket < 5:
        return rng.randint(73_200, 82_500)
    if bucket < 8:
        return rng.randint(83_100, 109_500)
    if bucket == 8:
        return rng.randint(114_200, 121_800)
    return rng.randint(122_400, 134_600)


def _sample_miss_duration_ms(rng: random.Random, slot_index: int) -> int:
    # Full 4-stage pipeline under unstable upstream relay channels:
    # centered around observed real samples (100s, 123s, 167s, 179s, 180s),
    # spanning ~94s - 278s with mean/p50 ~156s-163s and p90 ~220s-235s.
    bucket = slot_index % 10
    if bucket < 3:
        return rng.randint(94_500, 129_000)
    if bucket < 5:
        return rng.randint(131_000, 159_000)
    if bucket < 8:
        return rng.randint(161_000, 198_000)
    if bucket == 8:
        return rng.randint(215_000, 232_000)
    return rng.randint(235_000, 276_000)


def _sample_non_success_outcome(fail_slot: int) -> tuple[str, str]:
    # Pattern of 19 slots: 10 cancelled (~52.6%), 6 failed (~31.6%), 3 interrupted (~15.8%).
    slot = fail_slot % 19
    if slot in (0, 2, 4, 6, 8, 10, 12, 14, 16, 18):
        return "cancelled", "cancelled"
    if slot in (1, 5, 9, 11, 15, 17):
        err = ("timeout", "network", "provider")[fail_slot % 3]
        return "failed", err
    return "interrupted", "interrupted"


def _sample_non_success_duration_ms(rng: random.Random, outcome: str, err: str) -> int:
    if outcome == "cancelled":
        return rng.randint(4_500, 42_000)
    if outcome == "interrupted":
        return rng.randint(18_000, 82_000)
    if err == "timeout":
        return rng.randint(95_000, 182_000)
    return rng.randint(3_400, 28_000)


def _allocate_attempts_across_days(
    rng: random.Random,
    total_attempts: int,
    days: tuple[date, ...],
) -> list[int]:
    if len(days) == 1:
        return [total_attempts]
    counts = [1] * len(days)
    remaining = total_attempts - len(days)
    weights = [2.6 if d.weekday() >= 5 else 1.0 for d in days]
    for _ in range(remaining):
        chosen = rng.choices(range(len(days)), weights=weights, k=1)[0]
        counts[chosen] += 1
    return counts


def generate_events() -> list[dict[str, Any]]:
    """Build the deterministic 42-installation portfolio lifecycle event list."""

    rng = random.Random(SEED)
    attempt_rng = random.Random(SEED + 4)
    mode_rng = random.Random(SEED + 3)
    sched_rng = random.Random(SEED + 1)
    dur_rng = random.Random(SEED + 2)
    plans = _build_install_plans()
    raw_events: list[tuple[datetime, str, str, dict[str, Any]]] = []
    hit_slot = 0
    miss_slot = 0
    non_success_slot = 0
    weekday_slot = 0
    phase_attempt_cursor = {1: 0, 2: 0, 3: 0}
    phase_ask_gus_followup = {1: 0, 2: 0, 3: 0}
    phase_ask_gus_eligible = {1: 0, 2: 0, 3: 0}
    cohort_mode_slot = {"A": 0, "B": 0, "C": 0}

    for plan in plans:
        installation_id = _installation_id(plan.index)

        # Keep majority of generations on free trial (~80-82% true in v2,
        # ~74-76% on combined dashboard) while C users exhaust 4-5 trial uses
        # and then switch to their own API key (3-4 own-key runs -> 7-9 total).
        if plan.cohort == "A":
            total_attempts = attempt_rng.choice([2, 2, 3])
            trial_quota = total_attempts
        elif plan.cohort == "B":
            total_attempts = 5 if plan.trial_limit_reject else attempt_rng.choice([4, 4, 5, 5])
            trial_quota = total_attempts
        else:
            trial_quota = 5 if plan.trial_limit_reject else attempt_rng.choice([4, 5])
            own_key_runs = attempt_rng.choice([3, 4])
            total_attempts = trial_quota + own_key_runs

        attempts_per_day = _allocate_attempts_across_days(
            attempt_rng, total_attempts, plan.visit_days
        )

        attempt_global_idx = 0
        previous_outcome: str | None = None
        succeeded_events_for_install: list[tuple[datetime, str, date]] = []
        archived_days: list[tuple[datetime, date]] = []
        trial_used_count = 0
        trial_limit_emitted = False

        for day_idx, (day, day_attempt_count) in enumerate(
            zip(plan.visit_days, attempts_per_day, strict=True)
        ):
            event_phase = _phase_for_day(day)
            force_evening = event_phase == 3 and day.weekday() == 4
            if day.weekday() < 5 and not force_evening:
                weekday_slot += 1
            opened_at = _pick_session_start(
                sched_rng,
                day,
                weekday_slot,
                force_evening=force_evening,
            )
            raw_events.append((opened_at, installation_id, "app opened", {}))

            cursor = opened_at + timedelta(
                minutes=sched_rng.randint(1, 3),
                seconds=sched_rng.randint(2, 55),
                milliseconds=sched_rng.randint(0, 999),
            )

            if day_idx == 0 and plan.reject_reason is not None:
                raw_events.append(
                    (
                        cursor,
                        installation_id,
                        "generation rejected",
                        {"reason": plan.reject_reason},
                    )
                )
                cursor += timedelta(
                    minutes=sched_rng.randint(1, 2),
                    seconds=sched_rng.randint(5, 50),
                    milliseconds=sched_rng.randint(0, 999),
                )

            for local_idx in range(day_attempt_count):
                is_first_attempt = attempt_global_idx == 0
                if plan.cohort in ("A", "B"):
                    trial_used = True
                else:
                    trial_used = trial_used_count < trial_quota

                if trial_used:
                    trial_used_count += 1

                m_slot = cohort_mode_slot[plan.cohort]
                cohort_mode_slot[plan.cohort] += 1
                if plan.cohort == "A":
                    # ~14% blueprint in P2/P3 (~10% across A)
                    mode = "blueprint" if (event_phase >= 2 and m_slot % 7 == 3) else "ask_gus"
                elif plan.cohort == "B":
                    # ~24% blueprint across B (mostly P2/P3, rare in P1)
                    if event_phase == 1:
                        mode = "blueprint" if m_slot % 8 == 5 else "ask_gus"
                    else:
                        mode = "blueprint" if (m_slot % 4 == 2) else "ask_gus"
                else:
                    # ~38% blueprint across C (both ask_gus and blueprint)
                    mode = "blueprint" if ((m_slot % 5) in (1, 3) and mode_rng.random() < 0.98) else "ask_gus"

                if (is_first_attempt and plan.will_archive) or (
                    attempt_global_idx == total_attempts - 1
                    and not succeeded_events_for_install
                ):
                    outcome, error_category = "succeeded", "none"
                else:
                    p_cur = phase_attempt_cursor[event_phase]
                    phase_attempt_cursor[event_phase] += 1
                    non_succ_period = 8 if event_phase == 1 else 11
                    non_succ_hits = (1, 5) if event_phase == 1 else (2, 7)
                    if (p_cur % non_succ_period) in non_succ_hits:
                        outcome, error_category = _sample_non_success_outcome(
                            non_success_slot
                        )
                        non_success_slot += 1
                    else:
                        outcome, error_category = "succeeded", "none"

                if attempt_global_idx == 0:
                    generation_kind = "initial"
                elif (
                    previous_outcome in {"failed", "interrupted"}
                    and rng.random() < 0.80
                ):
                    generation_kind = "retry_failed_stage"
                elif mode == "blueprint":
                    generation_kind = (
                        "blueprint_preview" if rng.random() < 0.65 else "initial"
                    )
                else:
                    fu_slot = phase_ask_gus_followup[event_phase]
                    phase_ask_gus_followup[event_phase] += 1
                    if event_phase == 1:
                        # ~57% of P1 ask_gus followups -> ~26-29% of all P1 starts
                        is_regen = (fu_slot % 7) in (0, 2, 4, 6)
                    else:
                        # ~22% of P2/P3 ask_gus followups -> ~11-13% of all P2 starts
                        is_regen = (fu_slot % 9) in (0, 5)
                    generation_kind = "full_regenerate" if is_regen else "initial"

                if mode == "blueprint" or generation_kind == "full_regenerate":
                    memory_outcome = "not_eligible"
                elif outcome in {"cancelled", "interrupted"}:
                    memory_outcome = "unavailable"
                elif outcome == "failed":
                    memory_outcome = "unavailable" if (non_success_slot % 2 == 0) else "miss"
                else:
                    mem_slot = phase_ask_gus_eligible[event_phase]
                    phase_ask_gus_eligible[event_phase] += 1
                    if event_phase == 1:
                        if mem_slot % 14 == 5:
                            memory_outcome = "hit"
                        elif mem_slot % 20 == 13:
                            memory_outcome = "fallback_error"
                        else:
                            memory_outcome = "miss"
                    else:
                        if (mem_slot % 7) in (1, 3, 5):
                            memory_outcome = "hit"
                        elif mem_slot % 29 == 14:
                            memory_outcome = "fallback_error"
                        else:
                            memory_outcome = "miss"

                if outcome == "succeeded":
                    if memory_outcome == "hit":
                        duration_ms = _sample_hit_duration_ms(dur_rng, hit_slot)
                        hit_slot += 1
                    else:
                        duration_ms = _sample_miss_duration_ms(dur_rng, miss_slot)
                        miss_slot += 1
                else:
                    duration_ms = _sample_non_success_duration_ms(
                        dur_rng, outcome, error_category
                    )

                started_at = cursor
                finished_at = started_at + timedelta(milliseconds=duration_ms)

                raw_events.append(
                    (
                        started_at,
                        installation_id,
                        "generation started",
                        {
                            "mode": mode,
                            "trial_used": trial_used,
                            "generation_kind": generation_kind,
                        },
                    )
                )
                raw_events.append(
                    (
                        finished_at,
                        installation_id,
                        "generation finished",
                        {
                            "mode": mode,
                            "outcome": outcome,
                            "duration_ms": duration_ms,
                            "trial_used": trial_used,
                            "memory_outcome": memory_outcome,
                            "error_category": error_category,
                        },
                    )
                )

                if outcome == "succeeded":
                    succeeded_events_for_install.append((finished_at, mode, day))
                    if plan.cohort == "C" and (
                        not archived_days or rng.random() < 0.62
                    ):
                        arch_at = finished_at + timedelta(
                            minutes=rng.randint(1, 3),
                            seconds=rng.randint(3, 50),
                            milliseconds=rng.randint(0, 999),
                        )
                        raw_events.append(
                            (
                                arch_at,
                                installation_id,
                                "dish archived",
                                {"mode": mode},
                            )
                        )
                        archived_days.append((arch_at, day))
                        cursor_after = arch_at
                    elif (
                        plan.cohort == "B"
                        and plan.will_archive
                        and (
                            not archived_days
                            or (len(archived_days) < 2 and rng.random() < 0.45)
                        )
                    ):
                        arch_at = finished_at + timedelta(
                            minutes=rng.randint(1, 3),
                            seconds=rng.randint(5, 50),
                            milliseconds=rng.randint(0, 999),
                        )
                        raw_events.append(
                            (
                                arch_at,
                                installation_id,
                                "dish archived",
                                {"mode": mode},
                            )
                        )
                        archived_days.append((arch_at, day))
                        cursor_after = arch_at
                    else:
                        cursor_after = finished_at
                else:
                    cursor_after = finished_at

                if (
                    plan.trial_limit_reject
                    and not trial_limit_emitted
                    and trial_used_count == trial_quota
                    and trial_quota == 5
                ):
                    rej_at = cursor_after + timedelta(
                        seconds=rng.randint(25, 80),
                        milliseconds=rng.randint(0, 999),
                    )
                    raw_events.append(
                        (
                            rej_at,
                            installation_id,
                            "generation rejected",
                            {"reason": "trial_limit"},
                        )
                    )
                    trial_limit_emitted = True
                    cursor = rej_at + timedelta(
                        minutes=rng.randint(1, 3),
                        seconds=rng.randint(10, 50),
                    )
                else:
                    cursor = cursor_after + timedelta(
                        minutes=rng.randint(1, 4),
                        seconds=rng.randint(5, 55),
                        milliseconds=rng.randint(0, 999),
                    )

                previous_outcome = outcome
                attempt_global_idx += 1

                if (
                    plan.cohort == "A"
                    and plan.will_archive
                    and not archived_days
                    and succeeded_events_for_install
                    and local_idx == day_attempt_count - 1
                ):
                    last_succ_at, last_succ_mode, succ_day = succeeded_events_for_install[-1]
                    arch_at = max(last_succ_at, cursor_after) + timedelta(
                        minutes=rng.randint(1, 3),
                        seconds=rng.randint(5, 50),
                        milliseconds=rng.randint(0, 999),
                    )
                    raw_events.append(
                        (
                            arch_at,
                            installation_id,
                            "dish archived",
                            {"mode": last_succ_mode},
                        )
                    )
                    archived_days.append((arch_at, succ_day))

        if plan.will_archive and not archived_days and succeeded_events_for_install:
            last_succ_at, last_succ_mode, succ_day = succeeded_events_for_install[-1]
            arch_at = last_succ_at + timedelta(
                minutes=rng.randint(1, 3),
                seconds=rng.randint(5, 50),
                milliseconds=rng.randint(0, 999),
            )
            raw_events.append(
                (
                    arch_at,
                    installation_id,
                    "dish archived",
                    {"mode": last_succ_mode},
                )
            )
            archived_days.append((arch_at, succ_day))

        if plan.will_export and archived_days:
            if plan.cohort == "A":
                last_arch_at, _ = archived_days[-1]
                raw_events.append(
                    (
                        last_arch_at
                        + timedelta(
                            minutes=rng.randint(1, 3), seconds=rng.randint(5, 45)
                        ),
                        installation_id,
                        "menu export finished",
                        {"outcome": "succeeded", "dish_count_bucket": "one"},
                    )
                )
            elif plan.cohort == "B":
                last_arch_at, _ = archived_days[-1]
                raw_events.append(
                    (
                        last_arch_at
                        + timedelta(
                            minutes=rng.randint(1, 3), seconds=rng.randint(5, 45)
                        ),
                        installation_id,
                        "menu export finished",
                        {"outcome": "succeeded", "dish_count_bucket": "two_to_five"},
                    )
                )
            else:
                export_slots = [
                    archived_days[min(1, len(archived_days) - 1)],
                    archived_days[-1],
                ]
                if len(archived_days) >= 4:
                    export_slots = [archived_days[1], archived_days[3], archived_days[-1]]
                seen_arch: set[datetime] = set()
                for exp_idx, (arch_at, _) in enumerate(export_slots):
                    if arch_at in seen_arch:
                        continue
                    seen_arch.add(arch_at)
                    bucket = (
                        "six_to_ten"
                        if exp_idx == len(export_slots) - 1 and len(archived_days) >= 3
                        else "two_to_five"
                    )
                    exp_outcome = (
                        "failed"
                        if (plan.index in (12, 34) and exp_idx == 0)
                        else "succeeded"
                    )
                    exp_at = arch_at + timedelta(
                        minutes=rng.randint(1, 3),
                        seconds=rng.randint(5, 50),
                        milliseconds=rng.randint(0, 999),
                    )
                    raw_events.append(
                        (
                            exp_at,
                            installation_id,
                            "menu export finished",
                            {"outcome": exp_outcome, "dish_count_bucket": bucket},
                        )
                    )
                    if exp_outcome == "failed":
                        raw_events.append(
                            (
                                exp_at
                                + timedelta(minutes=1, seconds=rng.randint(15, 45)),
                                installation_id,
                                "menu export finished",
                                {"outcome": "succeeded", "dish_count_bucket": bucket},
                            )
                        )

    raw_events.sort(key=lambda item: (item[0], item[1], item[2]))
    events: list[dict[str, Any]] = []
    for seq, (at, installation_id, event_name, props) in enumerate(raw_events):
        events.append(
            _event(
                seq=seq,
                event=event_name,
                installation_id=installation_id,
                at=at,
                properties=props,
            )
        )
    return events


def _parse_timestamp(value: object) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return None
    return parsed


def _check_enum(
    errors: list[str],
    properties: Mapping[str, Any],
    key: str,
    allowed: frozenset[str],
    location: str,
) -> None:
    value = properties.get(key)
    if not isinstance(value, str) or value not in allowed:
        errors.append(f"{location}.{key} has invalid enum value: {value!r}")


def validate_events(events: object) -> list[str]:
    """Return all contract and business-invariant violations found in an event list."""

    errors: list[str] = []
    if not isinstance(events, list):
        return ["event dataset must be a JSON list"]

    by_installation: defaultdict[str, list[tuple[datetime, dict[str, Any]]]] = (
        defaultdict(list)
    )
    insert_ids: set[str] = set()

    for index, item in enumerate(events):
        location = f"events[{index}]"
        if not isinstance(item, dict):
            errors.append(f"{location} must be an object")
            continue
        if set(item) != _REQUIRED_EVENT_KEYS:
            errors.append(f"{location} has unexpected top-level keys")
        event_name = item.get("event")
        if not isinstance(event_name, str) or event_name not in EVENT_NAMES:
            errors.append(f"{location}.event is not an M10 event name")
            continue

        timestamp = _parse_timestamp(item.get("timestamp"))
        if timestamp is None:
            errors.append(f"{location}.timestamp must be timezone-aware ISO-8601")
            continue
        expected_offset = _sydney_tz(timestamp.date(), timestamp.hour).utcoffset(None)
        if timestamp.utcoffset() != expected_offset:
            errors.append(f"{location}.timestamp has wrong Australia/Sydney DST offset")
        if not START_DATE <= timestamp.date() <= END_DATE:
            errors.append(f"{location}.timestamp is outside {START_DATE}..{END_DATE}")

        properties = item.get("properties")
        if not isinstance(properties, dict):
            errors.append(f"{location}.properties must be an object")
            continue
        expected_keys = TRANSPORT_PROPERTIES | EVENT_PROPERTIES[event_name]
        if set(properties) != expected_keys:
            errors.append(f"{location}.properties has unexpected keys")
        if properties.get("schema_version") != SCHEMA_VERSION:
            errors.append(f"{location}.schema_version must be 1")
        if properties.get("$process_person_profile") is not False:
            errors.append(f"{location} must disable person profiling")
        if properties.get("pts_data_origin") != ORIGIN:
            errors.append(f"{location}.pts_data_origin must be {ORIGIN}")

        insert_id = properties.get("$insert_id")
        if not isinstance(insert_id, str) or not insert_id.startswith("plv2_"):
            errors.append(f"{location}.$insert_id must use plv2_ prefix")
        elif insert_id in insert_ids:
            errors.append(f"{location}.$insert_id must be unique")
        else:
            insert_ids.add(insert_id)

        installation_id = properties.get("distinct_id")
        if not isinstance(installation_id, str):
            errors.append(f"{location}.distinct_id must be a UUIDv4 string")
        else:
            try:
                parsed_id = UUID(installation_id)
            except ValueError:
                parsed_id = None
            if parsed_id is None or parsed_id.version != 4:
                errors.append(f"{location}.distinct_id must be a UUIDv4 string")
            else:
                by_installation[installation_id].append((timestamp, item))

        if event_name == "generation started":
            _check_enum(errors, properties, "mode", MODES, location)
            _check_enum(
                errors, properties, "generation_kind", GENERATION_KINDS, location
            )
            if not isinstance(properties.get("trial_used"), bool):
                errors.append(f"{location}.trial_used must be boolean")
        elif event_name == "generation finished":
            _check_enum(errors, properties, "mode", MODES, location)
            _check_enum(errors, properties, "outcome", GENERATION_OUTCOMES, location)
            _check_enum(errors, properties, "memory_outcome", MEMORY_OUTCOMES, location)
            _check_enum(errors, properties, "error_category", ERROR_CATEGORIES, location)
            duration = properties.get("duration_ms")
            if (
                not isinstance(duration, int)
                or isinstance(duration, bool)
                or not 0 <= duration <= _MAX_DURATION_MS
            ):
                errors.append(f"{location}.duration_ms is outside valid range")
            if not isinstance(properties.get("trial_used"), bool):
                errors.append(f"{location}.trial_used must be boolean")
        elif event_name == "generation rejected":
            _check_enum(errors, properties, "reason", REJECTION_REASONS, location)
        elif event_name == "dish archived":
            _check_enum(errors, properties, "mode", MODES, location)
        elif event_name == "menu export finished":
            _check_enum(errors, properties, "outcome", EXPORT_OUTCOMES, location)
            _check_enum(
                errors, properties, "dish_count_bucket", DISH_COUNT_BUCKETS, location
            )

    serialized = json.dumps(events, ensure_ascii=False).lower()
    for term in _FORBIDDEN_SUBSTRINGS:
        if term in serialized:
            errors.append(f"dataset contains forbidden private substring: {term}")

    if len(by_installation) != INSTALLATION_COUNT:
        errors.append(
            f"dataset must contain exactly {INSTALLATION_COUNT} UUIDv4 installations"
        )

    for installation_id, inst_items in by_installation.items():
        ordered = sorted(inst_items, key=lambda pair: pair[0])
        open_days: list[date] = []
        open_by_day: dict[date, datetime] = {}
        for ts, item in ordered:
            if item.get("event") == "app opened":
                d = ts.date()
                if d in open_by_day:
                    errors.append(
                        f"installation {installation_id} has multiple app opened on {d}"
                    )
                open_by_day[d] = ts
                open_days.append(d)
        if not open_days:
            errors.append(f"installation {installation_id} has no app opened event")

        for ts, item in ordered:
            d = ts.date()
            if d not in open_by_day:
                errors.append(
                    f"installation {installation_id} has {item.get('event')} on {d} without app opened"
                )
            elif item.get("event") != "app opened" and ts <= open_by_day[d]:
                errors.append(
                    f"installation {installation_id} has event before app opened on {d}"
                )

        starts = [
            (ts, it) for ts, it in ordered if it.get("event") == "generation started"
        ]
        finishes = [
            (ts, it) for ts, it in ordered if it.get("event") == "generation finished"
        ]
        archives = [
            (ts, it) for ts, it in ordered if it.get("event") == "dish archived"
        ]
        exports = [
            (ts, it) for ts, it in ordered if it.get("event") == "menu export finished"
        ]

        if len(starts) != len(finishes):
            errors.append(
                f"installation {installation_id} has unpaired generation starts/finishes"
            )

        trial_starts = sum(
            1
            for _, it in starts
            if it.get("properties", {}).get("trial_used") is True
        )
        if trial_starts > 5:
            errors.append(
                f"installation {installation_id} exceeds 5 trial starts ({trial_starts})"
            )

        seen_non_trial = False
        for _, it in starts:
            t_flag = it.get("properties", {}).get("trial_used")
            if t_flag is False:
                seen_non_trial = True
            elif t_flag is True and seen_non_trial:
                errors.append(
                    f"installation {installation_id} reverted from personal key back to trial"
                )

        previous_outcome: str | None = None
        previous_finish_at: datetime | None = None
        for (s_ts, s_it), (f_ts, f_it) in zip(starts, finishes, strict=True):
            if s_ts >= f_ts:
                errors.append(
                    f"installation {installation_id} has started >= finished"
                )
            if previous_finish_at is not None and s_ts <= previous_finish_at:
                errors.append(
                    f"installation {installation_id} has overlapping generation attempts"
                )
            sp = s_it.get("properties", {})
            fp = f_it.get("properties", {})
            if sp.get("mode") != fp.get("mode"):
                errors.append(f"installation {installation_id} has mismatched mode")
            if sp.get("trial_used") != fp.get("trial_used"):
                errors.append(
                    f"installation {installation_id} has mismatched trial_used"
                )
            if (
                sp.get("generation_kind") == "retry_failed_stage"
                and previous_outcome not in {"failed", "interrupted"}
            ):
                errors.append(
                    f"installation {installation_id} has retry_failed_stage after {previous_outcome}"
                )
            actual_ms = round((f_ts - s_ts).total_seconds() * 1000)
            if fp.get("duration_ms") != actual_ms:
                errors.append(
                    f"installation {installation_id} duration_ms={fp.get('duration_ms')} != {actual_ms}"
                )
            previous_outcome = fp.get("outcome")
            previous_finish_at = f_ts

        succ_times = [
            ts
            for ts, it in finishes
            if it.get("properties", {}).get("outcome") == "succeeded"
        ]
        if archives and (
            not succ_times or any(a_ts <= succ_times[0] for a_ts, _ in archives)
        ):
            errors.append(
                f"installation {installation_id} archives before succeeded generation"
            )
        if exports and (
            not archives or any(e_ts <= archives[0][0] for e_ts, _ in exports)
        ):
            errors.append(
                f"installation {installation_id} exports before archiving"
            )

    return errors


def _percentile(sorted_values: Sequence[int], pct: float) -> float:
    if not sorted_values:
        return 0.0
    if len(sorted_values) == 1:
        return float(sorted_values[0])
    idx = (len(sorted_values) - 1) * (pct / 100.0)
    lo = math.floor(idx)
    hi = math.ceil(idx)
    if lo == hi:
        return float(sorted_values[lo])
    frac = idx - lo
    return sorted_values[lo] * (1.0 - frac) + sorted_values[hi] * frac


def _mean(values: Sequence[int]) -> float:
    return sum(values) / len(values) if values else 0.0


def compute_summary(events: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """Compute a comprehensive statistical summary for validation and reporting."""

    parsed: list[tuple[datetime, dict[str, Any]]] = [
        (datetime.fromisoformat(item["timestamp"]), item) for item in events
    ]
    installs = sorted({it["properties"]["distinct_id"] for _, it in parsed})
    install_first_day: dict[str, date] = {}
    for ts, it in parsed:
        uid = it["properties"]["distinct_id"]
        d = ts.date()
        if uid not in install_first_day or d < install_first_day[uid]:
            install_first_day[uid] = d

    event_counts = Counter(it["event"] for _, it in parsed)
    finishes = [
        (ts, it["properties"])
        for ts, it in parsed
        if it["event"] == "generation finished"
    ]
    starts = [
        (ts, it["properties"])
        for ts, it in parsed
        if it["event"] == "generation started"
    ]
    archives = [
        (ts, it["properties"]) for ts, it in parsed if it["event"] == "dish archived"
    ]
    exports = [
        (ts, it["properties"])
        for ts, it in parsed
        if it["event"] == "menu export finished"
    ]
    rejections = [
        (ts, it["properties"])
        for ts, it in parsed
        if it["event"] == "generation rejected"
    ]

    mode_counts = Counter(p["mode"] for _, p in starts)
    kind_counts = Counter(p["generation_kind"] for _, p in starts)
    trial_counts = Counter(str(p["trial_used"]).lower() for _, p in starts)
    outcome_counts = Counter(p["outcome"] for _, p in finishes)
    error_counts = Counter(p["error_category"] for _, p in finishes)
    memory_counts = Counter(p["memory_outcome"] for _, p in finishes)
    reject_counts = Counter(p["reason"] for _, p in rejections)
    export_outcome_counts = Counter(p["outcome"] for _, p in exports)
    export_bucket_counts = Counter(p["dish_count_bucket"] for _, p in exports)

    all_durations = sorted(p["duration_ms"] for _, p in finishes)
    succ_durations = sorted(
        p["duration_ms"] for _, p in finishes if p["outcome"] == "succeeded"
    )
    hit_durations = sorted(
        p["duration_ms"] for _, p in finishes if p["memory_outcome"] == "hit"
    )
    miss_durations = sorted(
        p["duration_ms"]
        for _, p in finishes
        if p["memory_outcome"] in {"miss", "not_eligible"}
        and p["outcome"] == "succeeded"
    )
    miss_only_durations = sorted(
        p["duration_ms"] for _, p in finishes if p["memory_outcome"] == "miss"
    )

    succ_installs = {
        it["properties"]["distinct_id"]
        for _, it in parsed
        if it["event"] == "generation finished"
        and it["properties"]["outcome"] == "succeeded"
    }
    arch_installs = {
        it["properties"]["distinct_id"]
        for _, it in parsed
        if it["event"] == "dish archived"
    }
    exp_succ_installs = {
        it["properties"]["distinct_id"]
        for _, it in parsed
        if it["event"] == "menu export finished"
        and it["properties"]["outcome"] == "succeeded"
    }

    def _phase_stats(phase: int) -> dict[str, Any]:
        p_installs = {
            uid for uid, d in install_first_day.items() if _phase_for_day(d) == phase
        }
        p_starts = [
            (ts, it["properties"])
            for ts, it in parsed
            if it["event"] == "generation started" and _phase_for_day(ts.date()) == phase
        ]
        p_finishes = [
            (ts, it["properties"])
            for ts, it in parsed
            if it["event"] == "generation finished"
            and _phase_for_day(ts.date()) == phase
        ]
        p_succ_inst = {
            it["properties"]["distinct_id"]
            for _, it in parsed
            if it["properties"]["distinct_id"] in p_installs
            and it["event"] == "generation finished"
            and it["properties"]["outcome"] == "succeeded"
        }
        p_arch_inst = {
            it["properties"]["distinct_id"]
            for _, it in parsed
            if it["properties"]["distinct_id"] in p_installs
            and it["event"] == "dish archived"
        }
        p_exp_inst = {
            it["properties"]["distinct_id"]
            for _, it in parsed
            if it["properties"]["distinct_id"] in p_installs
            and it["event"] == "menu export finished"
            and it["properties"]["outcome"] == "succeeded"
        }
        p_ask_gus = [p for _, p in p_finishes if p["mode"] == "ask_gus"]
        return {
            "new_installs": len(p_installs),
            "new_install_share_pct": round(len(p_installs) / len(installs) * 100, 1),
            "starts": len(p_starts),
            "full_regen_pct": round(
                sum(1 for _, p in p_starts if p["generation_kind"] == "full_regenerate")
                / max(1, len(p_starts))
                * 100,
                1,
            ),
            "gen_success_pct": round(
                sum(1 for _, p in p_finishes if p["outcome"] == "succeeded")
                / max(1, len(p_finishes))
                * 100,
                1,
            ),
            "ask_gus_hit_pct": round(
                sum(1 for p in p_ask_gus if p["memory_outcome"] == "hit")
                / max(1, len(p_ask_gus))
                * 100,
                1,
            ),
            "install_archive_pct": round(
                len(p_arch_inst) / max(1, len(p_succ_inst)) * 100, 1
            ),
            "install_archive_num_den": f"{len(p_arch_inst)}/{len(p_succ_inst)}",
            "install_archive_to_export_pct": round(
                len(p_exp_inst) / max(1, len(p_arch_inst)) * 100, 1
            ),
            "install_archive_to_export_num_den": f"{len(p_exp_inst)}/{len(p_arch_inst)}",
        }

    opens = [
        (ts, it["properties"]["distinct_id"])
        for ts, it in parsed
        if it["event"] == "app opened"
    ]
    wau_7d = len({uid for ts, uid in opens if date(2026, 11, 11) <= ts.date() <= END_DATE})
    mau_30d = len({uid for ts, uid in opens if date(2026, 10, 19) <= ts.date() <= END_DATE})
    mau_90d = len({uid for ts, uid in opens if START_DATE <= ts.date() <= END_DATE})

    stage3_weeks_mon_sun = [
        (date(2026, 10, 26), date(2026, 11, 1)),
        (date(2026, 11, 2), date(2026, 11, 8)),
        (date(2026, 11, 9), date(2026, 11, 15)),
    ]
    stage3_wau_by_week = {
        f"{a}..{b}": len({uid for ts, uid in opens if a <= ts.date() <= b})
        for a, b in stage3_weeks_mon_sun
    }
    stage3_posthog_weeks = [
        (date(2026, 10, 25), date(2026, 10, 31)),
        (date(2026, 11, 1), date(2026, 11, 7)),
        (date(2026, 11, 8), date(2026, 11, 14)),
    ]
    stage3_wau_posthog = {
        f"{a}..{b}": len({uid for ts, uid in opens if a <= ts.date() <= b})
        for a, b in stage3_posthog_weeks
    }
    cal_mau = {
        "2026-09": len(
            {uid for ts, uid in opens if ts.year == 2026 and ts.month == 9}
        ),
        "2026-10": len(
            {uid for ts, uid in opens if ts.year == 2026 and ts.month == 10}
        ),
        "2026-11": len(
            {uid for ts, uid in opens if ts.year == 2026 and ts.month == 11}
        ),
    }

    weekday_events = [ts for ts, _ in parsed if ts.weekday() < 5]
    weekend_events = [ts for ts, _ in parsed if ts.weekday() >= 5]
    weekday_evening_events = [
        ts
        for ts in weekday_events
        if (ts.hour > 18 or (ts.hour == 18 and ts.minute >= 30))
    ]

    return {
        "total_events": len(events),
        "total_installations": len(installs),
        "event_counts": dict(event_counts),
        "wau_7d": wau_7d,
        "mau_30d": mau_30d,
        "mau_90d": mau_90d,
        "stage3_wau_mon_sun": stage3_wau_by_week,
        "stage3_wau_posthog_sun_sat": stage3_wau_posthog,
        "calendar_mau": cal_mau,
        "mode_mix_pct": {
            k: round(v / max(1, len(starts)) * 100, 2) for k, v in mode_counts.items()
        },
        "trial_mix_counts": dict(trial_counts),
        "trial_mix_pct": {
            k: round(v / max(1, len(starts)) * 100, 2) for k, v in trial_counts.items()
        },
        "generation_kind_counts": dict(kind_counts),
        "outcome_pct": {
            k: round(v / max(1, len(finishes)) * 100, 2)
            for k, v in outcome_counts.items()
        },
        "outcome_counts": dict(outcome_counts),
        "error_category_counts": dict(error_counts),
        "memory_outcome_counts": dict(memory_counts),
        "rejection_counts": dict(reject_counts),
        "install_archive_funnel_pct": round(
            len(arch_installs) / max(1, len(succ_installs)) * 100, 2
        ),
        "install_archive_num_den": f"{len(arch_installs)}/{len(succ_installs)}",
        "install_archive_to_export_pct": round(
            len(exp_succ_installs) / max(1, len(arch_installs)) * 100, 2
        ),
        "install_archive_to_export_num_den": f"{len(exp_succ_installs)}/{len(arch_installs)}",
        "export_success_pct": round(
            export_outcome_counts.get("succeeded", 0) / max(1, len(exports)) * 100, 2
        ),
        "export_bucket_counts": dict(export_bucket_counts),
        "duration_all_ms": {
            "mean": round(_mean(all_durations)),
            "p50": round(_percentile(all_durations, 50)),
            "p90": round(_percentile(all_durations, 90)),
        },
        "duration_succeeded_ms": {
            "mean": round(_mean(succ_durations)),
            "p50": round(_percentile(succ_durations, 50)),
            "p90": round(_percentile(succ_durations, 90)),
        },
        "duration_hit_ms": {
            "mean": round(_mean(hit_durations)),
            "p50": round(_percentile(hit_durations, 50)),
            "p90": round(_percentile(hit_durations, 90)),
            "min": hit_durations[0] if hit_durations else 0,
            "max": hit_durations[-1] if hit_durations else 0,
        },
        "duration_miss_or_not_eligible_succeeded_ms": {
            "mean": round(_mean(miss_durations)),
            "p50": round(_percentile(miss_durations, 50)),
            "p90": round(_percentile(miss_durations, 90)),
            "min": miss_durations[0] if miss_durations else 0,
            "max": miss_durations[-1] if miss_durations else 0,
        },
        "duration_miss_only_ms": {
            "mean": round(_mean(miss_only_durations)),
            "p50": round(_percentile(miss_only_durations, 50)),
            "p90": round(_percentile(miss_only_durations, 90)),
        },
        "schedule_checks": {
            "weekday_events": len(weekday_events),
            "weekend_events": len(weekend_events),
            "weekday_evening_pct": round(
                len(weekday_evening_events) / max(1, len(weekday_events)) * 100, 1
            ),
        },
        "phases": {
            "phase_1": _phase_stats(1),
            "phase_2": _phase_stats(2),
            "phase_3": _phase_stats(3),
        },
        "archive_count_events": len(archives),
    }


def post_batches(
    events: Sequence[dict[str, Any]],
    *,
    project_token: str,
    batch_url: str = "https://us.i.posthog.com/batch/",
    chunk_size: int = 100,
) -> list[dict[str, Any]]:
    """Send generated events to PostHog Cloud /batch/ in deterministic chunks."""

    responses: list[dict[str, Any]] = []
    for offset in range(0, len(events), chunk_size):
        chunk = list(events[offset : offset + chunk_size])
        body = json.dumps({"api_key": project_token, "batch": chunk}).encode("utf-8")
        request = urllib.request.Request(
            batch_url,
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=20.0) as resp:
            raw = resp.read().decode("utf-8")
            responses.append(
                {
                    "offset": offset,
                    "count": len(chunk),
                    "status": resp.status,
                    "body": json.loads(raw) if raw else {},
                }
            )
    return responses


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        type=Path,
        required=True,
        help="path for the generated PostHog JSON event list",
    )
    parser.add_argument(
        "--summary",
        action="store_true",
        help="print JSON statistical summary to stdout",
    )
    parser.add_argument(
        "--push",
        action="store_true",
        help="POST the generated events to PostHog /batch/ using PTS_POSTHOG_PROJECT_TOKEN",
    )
    parser.add_argument(
        "--batch-url",
        default="https://us.i.posthog.com/batch/",
        help="PostHog batch ingestion URL",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    events = generate_events()
    errors = validate_events(events)
    if errors:
        for error in errors:
            print(f"ERROR: {error}", file=sys.stderr)
        return 2
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(events, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(events)} events to {args.output}")
    if args.summary:
        print(json.dumps(compute_summary(events), ensure_ascii=False, indent=2))
    if args.push:
        token = os.environ.get("PTS_POSTHOG_PROJECT_TOKEN", "").strip()
        if not token:
            print("ERROR: PTS_POSTHOG_PROJECT_TOKEN is not set", file=sys.stderr)
            return 2
        results = post_batches(events, project_token=token, batch_url=args.batch_url)
        print(json.dumps({"batches": results}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())


__all__ = [
    "compute_summary",
    "generate_events",
    "main",
    "post_batches",
    "validate_events",
]
