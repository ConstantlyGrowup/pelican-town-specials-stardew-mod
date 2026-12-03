"""Contract and distribution tests for the portfolio lifecycle PostHog dataset."""

from __future__ import annotations

import copy
import json
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from uuid import UUID

import pytest

REPO_ROOT = Path(__file__).resolve().parents[3]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.telemetry.portfolio_lifecycle_events import (
    END_DATE,
    INSTALLATION_COUNT,
    ORIGIN,
    START_DATE,
    TRANSPORT_PROPERTIES,
    compute_summary,
    generate_events,
    main,
    validate_events,
)

from pelican_town_specials.domain.telemetry import (
    TELEMETRY_SCHEMA_VERSION,
    DishCountBucket,
    ErrorCategory,
    ExportOutcome,
    GenerationKind,
    GenerationOutcome,
    MemoryOutcome,
    RejectionReason,
    TelemetryEvent,
    TelemetryMode,
)


def _by_installation(
    events: list[dict[str, object]],
) -> dict[str, list[dict[str, object]]]:
    grouped: dict[str, list[dict[str, object]]] = defaultdict(list)
    for event in events:
        properties = event["properties"]
        assert isinstance(properties, dict)
        installation_id = properties["distinct_id"]
        assert isinstance(installation_id, str)
        grouped[installation_id].append(event)
    return dict(grouped)


def test_dataset_is_deterministic_and_validates_against_domain_models() -> None:
    first = generate_events()
    second = generate_events()

    assert first == second
    assert validate_events(first) == []
    grouped = _by_installation(first)
    assert len(grouped) == INSTALLATION_COUNT
    assert all(UUID(uid).version == 4 for uid in grouped)

    insert_ids = {event["properties"]["$insert_id"] for event in first}  # type: ignore[index]
    assert len(insert_ids) == len(first)

    # Validate every event payload against the frozen M10 domain factories.
    for event in first:
        props = dict(event["properties"])  # type: ignore[arg-type]
        assert props["schema_version"] == TELEMETRY_SCHEMA_VERSION
        assert props["$process_person_profile"] is False
        assert props["pts_data_origin"] == ORIGIN
        for key in TRANSPORT_PROPERTIES:
            props.pop(key)
        name = event["event"]
        if name == "app opened":
            validated = TelemetryEvent.app_opened()
        elif name == "generation started":
            validated = TelemetryEvent.generation_started(
                mode=TelemetryMode(props["mode"]),
                trial_used=props["trial_used"],
                generation_kind=GenerationKind(props["generation_kind"]),
            )
        elif name == "generation finished":
            validated = TelemetryEvent.generation_finished(
                mode=TelemetryMode(props["mode"]),
                outcome=GenerationOutcome(props["outcome"]),
                duration_ms=props["duration_ms"],
                trial_used=props["trial_used"],
                memory_outcome=MemoryOutcome(props["memory_outcome"]),
                error_category=ErrorCategory(props["error_category"]),
            )
        elif name == "generation rejected":
            validated = TelemetryEvent.generation_rejected(
                reason=RejectionReason(props["reason"]),
            )
        elif name == "dish archived":
            validated = TelemetryEvent.dish_archived(mode=TelemetryMode(props["mode"]))
        else:
            assert name == "menu export finished"
            validated = TelemetryEvent.menu_export_finished(
                outcome=ExportOutcome(props["outcome"]),
                dish_count_bucket=DishCountBucket(props["dish_count_bucket"]),
            )
        assert validated.model_dump(mode="json") == {"event": name, "properties": props}


def test_timestamps_cover_window_respect_sydney_dst_and_realistic_schedule() -> None:
    events = generate_events()
    timestamps = [datetime.fromisoformat(item["timestamp"]) for item in events]  # type: ignore[arg-type]
    dates = [ts.date() for ts in timestamps]

    assert min(dates) >= START_DATE
    assert max(dates) <= END_DATE
    assert any(d < date(2026, 10, 4) for d in dates)
    assert any(d >= date(2026, 10, 4) for d in dates)

    for ts in timestamps:
        expected = timedelta(hours=10) if ts.date() < date(2026, 10, 4) else timedelta(hours=11)
        assert ts.utcoffset() == expected

    # Ensure sub-minute randomization (not hard-aligned to :00:00).
    assert any(ts.minute != 0 or ts.second != 0 for ts in timestamps)

    summary = compute_summary(events)
    sched = summary["schedule_checks"]
    assert sched["weekend_events"] > sched["weekday_events"]
    assert 70.0 <= sched["weekday_evening_pct"] <= 85.0


def test_cohorts_trial_limits_and_sequence_invariants() -> None:
    events = generate_events()
    grouped = _by_installation(events)

    cohort_a = 0
    cohort_b = 0
    cohort_c = 0
    cohort_a_rejected = 0
    cohort_a_archived = 0
    cohort_a_exported = 0
    cohort_b_archived = 0
    cohort_b_exported = 0
    cohort_c_archived = 0
    cohort_c_exported = 0

    for inst_events in grouped.values():
        opens = [e for e in inst_events if e["event"] == "app opened"]
        starts = [e for e in inst_events if e["event"] == "generation started"]
        finishes = [e for e in inst_events if e["event"] == "generation finished"]
        rejects = [e for e in inst_events if e["event"] == "generation rejected"]
        archives = [e for e in inst_events if e["event"] == "dish archived"]
        exports = [e for e in inst_events if e["event"] == "menu export finished"]

        open_days = [datetime.fromisoformat(e["timestamp"]).date() for e in opens]  # type: ignore[arg-type]
        assert len(open_days) == len(set(open_days))
        assert len(starts) == len(finishes)

        trial_flags = [s["properties"]["trial_used"] for s in starts]  # type: ignore[index]
        assert sum(flag is True for flag in trial_flags) <= 5
        has_personal = any(flag is False for flag in trial_flags)

        if len(open_days) == 1:
            cohort_a += 1
            assert all(flag is True for flag in trial_flags)
            assert 1 <= len(starts) <= 3
            if rejects:
                cohort_a_rejected += 1
            if archives:
                cohort_a_archived += 1
            if exports:
                cohort_a_exported += 1
                assert all(
                    e["properties"]["dish_count_bucket"] == "one"  # type: ignore[index]
                    for e in exports
                )
        elif not has_personal:
            cohort_b += 1
            assert 2 <= len(open_days) <= 3
            assert (max(open_days) - min(open_days)).days <= 10
            assert 3 <= len(starts) <= 5
            if archives:
                cohort_b_archived += 1
            if any(e["properties"]["outcome"] == "succeeded" for e in exports):  # type: ignore[index]
                cohort_b_exported += 1
        else:
            cohort_c += 1
            assert 4 <= len(open_days) <= 8
            assert 6 <= len(starts) <= 12
            assert 2 <= sum(flag is True for flag in trial_flags) <= 5
            if archives:
                cohort_c_archived += 1
            if exports:
                cohort_c_exported += 1

        previous_outcome: str | None = None
        previous_finish_at: datetime | None = None
        for start, finish in zip(starts, finishes, strict=True):
            sp = start["properties"]
            fp = finish["properties"]
            assert isinstance(sp, dict) and isinstance(fp, dict)
            if sp["generation_kind"] == "retry_failed_stage":
                assert previous_outcome in {"failed", "interrupted"}
            start_at = datetime.fromisoformat(start["timestamp"])  # type: ignore[arg-type]
            finish_at = datetime.fromisoformat(finish["timestamp"])  # type: ignore[arg-type]
            if previous_finish_at is not None:
                assert start_at > previous_finish_at
            assert fp["duration_ms"] == round((finish_at - start_at).total_seconds() * 1000)
            previous_outcome = str(fp["outcome"])
            previous_finish_at = finish_at

    assert cohort_a == 20
    assert cohort_b == 13
    assert cohort_c == 9
    assert cohort_a_rejected == 5
    assert 4 <= cohort_a_archived <= 5
    assert 1 <= cohort_a_exported <= 2
    assert 9 <= cohort_b_archived <= 11
    assert cohort_b_exported == 8
    assert cohort_c_archived == 9
    assert cohort_c_exported == 9


def test_lifecycle_metrics_match_target_distributions() -> None:
    events = generate_events()
    summary = compute_summary(events)

    # Retention & activity targets
    assert 4 <= summary["wau_7d"] <= 7
    assert 15 <= summary["mau_30d"] <= 22
    assert summary["mau_90d"] == 42
    for wau in summary["stage3_wau_mon_sun"].values():
        assert 4 <= wau <= 7
    for wau in summary["stage3_wau_posthog_sun_sat"].values():
        assert 4 <= wau <= 7
    for mau in summary["calendar_mau"].values():
        assert 15 <= mau <= 22

    # Overall core KPI targets
    assert 72.0 <= summary["mode_mix_pct"]["ask_gus"] <= 78.0
    assert 22.0 <= summary["mode_mix_pct"]["blueprint"] <= 28.0
    assert 75.0 <= summary["trial_mix_pct"]["true"] <= 85.0
    assert 15.0 <= summary["trial_mix_pct"]["false"] <= 25.0
    assert 80.0 <= summary["outcome_pct"]["succeeded"] <= 85.0
    assert 7.0 <= summary["outcome_pct"]["cancelled"] <= 10.0
    assert 5.0 <= summary["outcome_pct"]["failed"] <= 8.0
    assert 2.0 <= summary["outcome_pct"]["interrupted"] <= 3.0
    assert {"timeout", "network", "provider"} <= set(summary["error_category_counts"])
    assert 48.0 <= summary["install_archive_funnel_pct"] <= 56.0
    assert summary["export_success_pct"] >= 90.0

    # Latency realism & memory speedup: miss ~100-180s+ (mean/p50 ~150-165s),
    # hit ~55-135s (mean/p50 ~80-90s, clearly faster than miss).
    hit = summary["duration_hit_ms"]
    miss = summary["duration_miss_or_not_eligible_succeeded_ms"]
    assert 50_000 <= hit["min"] and hit["max"] <= 140_000
    assert 75_000 <= hit["mean"] <= 95_000
    assert 72_000 <= hit["p50"] <= 92_000
    assert 108_000 <= hit["p90"] <= 128_000
    assert 90_000 <= miss["min"] and miss["max"] <= 285_000
    assert 145_000 <= miss["mean"] <= 175_000
    assert 140_000 <= miss["p50"] <= 170_000
    assert 215_000 <= miss["p90"] <= 245_000
    assert hit["p50"] < miss["p50"] * 0.65
    assert hit["p90"] < miss["p90"] * 0.65

    # Phase progression targets
    p1 = summary["phases"]["phase_1"]
    p2 = summary["phases"]["phase_2"]
    p3 = summary["phases"]["phase_3"]
    assert 33.0 <= p1["new_install_share_pct"] <= 38.0
    assert 57.0 <= p2["new_install_share_pct"] <= 62.0
    assert p3["new_installs"] == 2
    assert 25.0 <= p1["full_regen_pct"] <= 30.0
    assert 35.0 <= p1["install_archive_pct"] <= 40.0
    assert 10.0 <= p2["full_regen_pct"] <= 14.0
    assert 82.0 <= p2["gen_success_pct"] <= 86.0
    assert 52.0 <= p2["install_archive_pct"] <= 58.0
    assert p2["install_archive_to_export_pct"] >= 75.0
    assert 28.0 <= p2["ask_gus_hit_pct"] <= 35.0


def test_every_event_has_transport_fields_and_no_private_data() -> None:
    events = generate_events()
    serialized = json.dumps(events, ensure_ascii=False).lower()
    for term in (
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
    ):
        assert term not in serialized


def _mutate_duration(events: list[dict[str, object]]) -> None:
    finish = next(e for e in events if e["event"] == "generation finished")
    finish["properties"]["duration_ms"] = 1  # type: ignore[index]


def _mutate_wrong_dst(events: list[dict[str, object]]) -> None:
    events[0]["timestamp"] = "2026-10-10T19:00:00.000+10:00"


@pytest.mark.parametrize(
    "mutate",
    (
        lambda ev: ev[0]["properties"].update(pts_data_origin="wrong"),
        lambda ev: ev[0]["properties"].update(prompt="secret"),
        lambda ev: ev[0]["properties"].update(schema_version=2),
        lambda ev: ev[0].update(timestamp="2026-09-01T12:00:00.000+10:00"),
        _mutate_duration,
        _mutate_wrong_dst,
    ),
)
def test_validator_rejects_contract_violations(mutate: object) -> None:
    events = copy.deepcopy(generate_events())
    assert callable(mutate)
    mutate(events)  # type: ignore[operator]
    assert validate_events(events)


def test_cli_writes_validated_json_and_summary(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    output = tmp_path / "portfolio" / "events.json"
    assert main(["--output", str(output), "--summary"]) == 0
    captured = capsys.readouterr()
    assert "Wrote " in captured.out
    loaded = json.loads(output.read_text(encoding="utf-8"))
    assert loaded == generate_events()
