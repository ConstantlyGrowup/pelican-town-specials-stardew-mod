from __future__ import annotations

import io
import logging
import zipfile
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from pelican_town_specials.api.app import _personal_provider_configured, create_app
from pelican_town_specials.api.security import SecurityConfig, SecurityState
from pelican_town_specials.application.telemetry import NoopTelemetryRecorder
from pelican_town_specials.application.trial import (
    TRIAL_CHAT_BASE_URL,
    TRIAL_IMAGE_MODEL,
    TrialAccessService,
)
from pelican_town_specials.domain.telemetry import TelemetryEvent
from pelican_town_specials.observability.logging import LOG_FILE_NAME, log_event
from pelican_town_specials.persistence.secret_store import (
    CHAT_API_KEY_ENV_VAR,
    IMAGE_API_KEY_ENV_VAR,
    ProviderChannel,
    WindowsEnvironmentSecretStore,
)
from pelican_town_specials.persistence.workspace import WorkspacePaths


@dataclass
class FakeEnvironmentAdapter:
    process: dict[str, str] = field(default_factory=dict)
    current_user: dict[str, str] = field(default_factory=dict)

    def get_process(self, name: str) -> str | None:
        return self.process.get(name)

    def set_process(self, name: str, value: str) -> None:
        self.process[name] = value

    def delete_process(self, name: str) -> None:
        self.process.pop(name, None)

    def get_current_user(self, name: str) -> str | None:
        return self.current_user.get(name)

    def set_current_user(self, name: str, value: str) -> None:
        self.current_user[name] = value

    def delete_current_user(self, name: str) -> None:
        self.current_user.pop(name, None)


def _valid_settings() -> dict[str, object]:
    return {
        "providerKind": "OPENAI_COMPATIBLE",
        "chatBaseUrl": "https://example.test/v1",
        "imageBaseUrl": "https://example.test/v1",
        "visionModel": "vision-model",
        "textModel": "text-model",
        "imageModel": "image-model",
        "chatTimeoutSeconds": 120,
        "imageTimeoutSeconds": 300,
        "maxAutomaticRetries": 2,
    }


def test_create_app_registers_settings_and_preserves_health(
    tmp_path: Path,
) -> None:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    adapter = FakeEnvironmentAdapter()
    secret_store = WindowsEnvironmentSecretStore(adapter)
    security = SecurityState(
        config=SecurityConfig(
            allowed_hosts=frozenset({"testserver"}),
            expected_port=None,
            allowed_origins=frozenset({"http://testserver"}),
        )
    )
    client = TestClient(
        create_app(
            workspace_paths=workspace,
            secret_store=secret_store,
            security_state=security,
        )
    )
    launch_token = security.issue_launch_token()
    bootstrap_response = client.post(
        "/session/bootstrap",
        json={"launchToken": launch_token},
        headers={"Host": "testserver"},
    )
    csrf_token = bootstrap_response.headers["x-pts-csrf"]
    session_headers = {"Host": "testserver"}
    mutation_headers = {
        **session_headers,
        "Origin": "http://testserver",
        "X-PTS-CSRF": csrf_token,
    }

    assert client.get("/api/v1/health").status_code == 200
    assert bootstrap_response.status_code == 204
    settings_response = client.get(
        "/api/v1/settings/provider",
        headers=session_headers,
    )

    assert settings_response.status_code == 200
    assert settings_response.json()["chatApiKeyConfigured"] is False
    assert settings_response.json()["imageApiKeyConfigured"] is False

    key = "sk-create-app-wiring-sentinel"
    put_key = client.put(
        "/api/v1/settings/provider/keys/chat",
        json={"apiKey": key},
        headers=mutation_headers,
    )
    assert put_key.status_code == 200
    assert key not in put_key.text
    assert adapter.current_user[CHAT_API_KEY_ENV_VAR] == key

    saved = client.put(
        "/api/v1/settings/provider",
        json=_valid_settings(),
        headers=mutation_headers,
    )
    assert saved.status_code == 200
    assert client.get(
        "/api/v1/settings/provider",
        headers=session_headers,
    ).json() == {
        **_valid_settings(),
        "chatApiKeyConfigured": True,
        "chatApiKeySource": "ENVIRONMENT",
        "imageApiKeyConfigured": False,
        "imageApiKeySource": "NONE",
    }


def test_create_app_wires_task9_services_and_routes(tmp_path: Path) -> None:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    adapter = FakeEnvironmentAdapter()
    secret_store = WindowsEnvironmentSecretStore(adapter)
    security = SecurityState(
        config=SecurityConfig(
            allowed_hosts=frozenset({"testserver"}),
            expected_port=None,
            allowed_origins=frozenset({"http://testserver"}),
        )
    )
    app = create_app(
        workspace_paths=workspace,
        secret_store=secret_store,
        security_state=security,
    )

    assert hasattr(app.state, "asset_service")
    assert hasattr(app.state, "draft_service")
    assert hasattr(app.state, "cookbook_service")
    assert hasattr(app.state, "asset_store")
    assert hasattr(app.state, "draft_repository")
    assert hasattr(app.state, "archive_repository")
    assert hasattr(app.state, "vanilla_catalog")

    paths = set(app.openapi()["paths"])
    for path in (
        "/api/v1/assets/images",
        "/api/v1/assets/{asset_id}",
        "/api/v1/drafts",
        "/api/v1/drafts/{draft_id}",
        "/api/v1/drafts/{draft_id}/convert-to-blueprint",
        "/api/v1/drafts/{draft_id}/archive",
        "/api/v1/drafts/{draft_id}/discard",
        "/api/v1/drafts/{draft_id}/generation",
        "/api/v1/cookbook",
        "/api/v1/cookbook/{dish_id}",
    ):
        assert path in paths
    assert "/api/v1/settings/provider/trial/preference" in paths


def test_personal_provider_configured_requires_both_keys_and_all_models() -> None:
    from pelican_town_specials.application.settings import ProviderSettingsView
    from pelican_town_specials.persistence.secret_store import ApiKeySource

    view = ProviderSettingsView(
        providerKind="OPENAI_COMPATIBLE",
        chatBaseUrl="https://example.test/v1",
        imageBaseUrl="https://example.test/v1",
        visionModel="vision-model",
        textModel="text-model",
        imageModel="image-model",
        chatTimeoutSeconds=120,
        imageTimeoutSeconds=300,
        maxAutomaticRetries=2,
        chatApiKeyConfigured=True,
        chatApiKeySource=ApiKeySource.ENVIRONMENT,
        imageApiKeyConfigured=True,
        imageApiKeySource=ApiKeySource.ENVIRONMENT,
    )

    class Settings:
        def __init__(self, value: object) -> None:
            self.value = value

        def get_provider_settings(self) -> object:
            if isinstance(self.value, BaseException):
                raise self.value
            return self.value

    assert _personal_provider_configured(Settings(view))() is True
    for field_name in ("chat_api_key_configured", "image_api_key_configured"):
        partial = view.model_copy(update={field_name: False})
        assert not _personal_provider_configured(Settings(partial))()
    for field_name in ("text_model", "vision_model", "image_model"):
        partial = view.model_copy(update={field_name: ""})
        assert not _personal_provider_configured(Settings(partial))()
    assert _personal_provider_configured(Settings(RuntimeError("corrupt settings")))() is False


def test_app_redacts_both_personal_and_trial_channels_from_observability(
    tmp_path: Path, caplog,
) -> None:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    personal_keys = {CHAT_API_KEY_ENV_VAR: "talk-value", IMAGE_API_KEY_ENV_VAR: "draw-value"}
    trial_keys = {ProviderChannel.CHAT: "trial-talk-value", ProviderChannel.IMAGE: "trial-draw-value"}
    trial_service = TrialAccessService(workspace, key_provider=trial_keys.get)
    app = create_app(
        workspace_paths=workspace,
        secret_store=WindowsEnvironmentSecretStore(FakeEnvironmentAdapter(current_user=personal_keys)),
        trial_access_service=trial_service,
        telemetry_recorder=NoopTelemetryRecorder(),
    )
    secrets = (*personal_keys.values(), *trial_keys.values(), TRIAL_CHAT_BASE_URL, TRIAL_IMAGE_MODEL)
    log_path = workspace.app_state_dir / "logs" / LOG_FILE_NAME
    log_event(logging.INFO, stage="TEST", usage={"providerEcho": list(secrets)})
    written = log_path.read_text(encoding="utf-8")
    assert "[REDACTED]" in written

    with caplog.at_level(logging.INFO, logger="httpx"):
        logging.getLogger("httpx").info("Trial request: %s", TRIAL_CHAT_BASE_URL)

    with log_path.open("a", encoding="utf-8") as handle:
        handle.write("Legacy provider echo " + " ".join(secrets) + "\n")
    bundle = app.state.diagnostics_builder.build("test-redaction")
    with zipfile.ZipFile(io.BytesIO(bundle)) as archive:
        exported = "\n".join(archive.read(name).decode("utf-8") for name in archive.namelist())

    for secret in secrets:
        assert secret not in written
        assert secret not in exported
        assert secret not in caplog.text


def test_startup_sweep_recovers_orphaned_generating_draft(
    tmp_path: Path,
) -> None:
    """Task 19.6: the startup sweep recovers a draft a previous process left in
    a generating state (a genuine cross-process orphan), so the app is not stuck
    on restart. It is scoped to orphans only — a live in-process generation is
    never swept."""
    from datetime import UTC, datetime
    from uuid import uuid4

    from backend.tests.domain.factories import make_draft as make_domain_draft

    from pelican_town_specials.domain.assets import AssetKind, MediaType
    from pelican_town_specials.domain.common import DraftMode
    from pelican_town_specials.domain.draft import (
        AttemptStatus,
        DraftStatus,
        GenerationAttempt,
        GenerationAttemptKind,
        GenerationStage,
        StageAttempt,
        StageStatus,
    )
    from pelican_town_specials.persistence.asset_store import (
        AssetMetadata,
        FileAssetStore,
    )
    from pelican_town_specials.persistence.repositories import (
        DraftRepository,
        GenerationAttemptRepository,
    )

    workspace = WorkspacePaths.create(tmp_path / "workspace")
    asset_store = FileAssetStore(workspace)
    draft_repository = DraftRepository(workspace)
    attempt_repository = GenerationAttemptRepository(workspace)

    import io

    from PIL import Image

    png_bytes = io.BytesIO()
    Image.new("RGB", (16, 16), "blue").save(png_bytes, format="PNG")
    ref = asset_store.put(
        png_bytes.getvalue(),
        AssetMetadata(
            kind=AssetKind.ORIGINAL_IMAGE,
            mediaType=MediaType.PNG,
            fileExtension=".png",
            width=16,
            height=16,
        ),
    )
    draft = make_domain_draft(
        mode=DraftMode.ASK_GUS, status=DraftStatus.GENERATING, revision=1
    )
    source = draft.source.model_copy(
        update={"original_image_asset_id": ref.asset_id}
    )
    draft = draft.model_copy(
        update={"source": source, "active_attempt_id": uuid4()}
    )
    draft = draft_repository.save(draft, expected_revision=None)
    now = datetime.now(UTC)
    attempt_id = draft.active_attempt_id
    assert attempt_id is not None
    attempt_repository.save(
        GenerationAttempt(
            attempt_id=attempt_id,
            draft_id=draft.draft_id,
            kind=GenerationAttemptKind.INITIAL,
            source_revision=draft.revision,
            status=AttemptStatus.RUNNING,
            current_stage=GenerationStage.DISH_ANALYSIS,
            stages=[
                StageAttempt(
                    stage=GenerationStage.DISH_ANALYSIS,
                    status=StageStatus.RUNNING,
                    retry_count=0,
                    started_at=now,
                    finished_at=None,
                )
            ],
            candidate_record_path=None,
            started_at=now,
            finished_at=None,
            error=None,
        )
    )

    security = SecurityState(
        config=SecurityConfig(
            allowed_hosts=frozenset({"testserver"}),
            expected_port=None,
            allowed_origins=frozenset({"http://testserver"}),
        )
    )
    client = TestClient(
        create_app(
            workspace_paths=workspace,
            security_state=security,
            enable_docs=False,
        )
    )
    with client:
        pass  # lifespan startup runs the sweep

    restored = draft_repository.get(draft.draft_id)
    assert restored.status is DraftStatus.READY
    assert restored.active_attempt_id is None
    assert restored.last_attempt_id == attempt_id
    persisted = attempt_repository.get(attempt_id)
    assert persisted.status is AttemptStatus.INTERRUPTED


@dataclass
class RecordingTelemetryRecorder:
    enabled: bool = True
    events: list[TelemetryEvent] = field(default_factory=list)
    starts: int = 0
    shutdowns: int = 0

    async def start(self) -> None:
        self.starts += 1

    def record(self, event: TelemetryEvent) -> None:
        self.events.append(event)

    async def shutdown(self, *, timeout_seconds: float = 1.0) -> None:
        self.shutdowns += 1


def _test_security() -> SecurityState:
    return SecurityState(
        config=SecurityConfig(
            allowed_hosts=frozenset({"testserver"}),
            expected_port=None,
            allowed_origins=frozenset({"http://testserver"}),
        )
    )


def test_lifespan_records_one_daily_open_and_closes_the_recorder(
    tmp_path: Path,
) -> None:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    recorder = RecordingTelemetryRecorder()
    app = create_app(
        workspace_paths=workspace,
        security_state=_test_security(),
        telemetry_recorder=recorder,
        telemetry_clock=lambda: date(2026, 8, 27),
        enable_docs=False,
    )

    with TestClient(app) as client:
        assert client.get("/api/v1/health").status_code == 200

    assert recorder.starts == 1
    assert recorder.shutdowns == 1
    assert [event.event.value for event in recorder.events] == ["app opened"]
    state = app.state.telemetry_state_store.read()
    assert state is not None
    assert state.last_daily_open_date == date(2026, 8, 27)

    second_recorder = RecordingTelemetryRecorder()
    with TestClient(
        create_app(
            workspace_paths=workspace,
            security_state=_test_security(),
            telemetry_recorder=second_recorder,
            telemetry_clock=lambda: date(2026, 8, 27),
            enable_docs=False,
        )
    ) as client:
        assert client.get("/api/v1/health").status_code == 200
    assert second_recorder.events == []


def test_noop_lifespan_does_not_claim_daily_open(tmp_path: Path) -> None:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    app = create_app(
        workspace_paths=workspace,
        security_state=_test_security(),
        enable_docs=False,
    )

    with TestClient(app) as client:
        assert client.get("/api/v1/health").status_code == 200

    assert isinstance(app.state.telemetry_recorder, NoopTelemetryRecorder)
    state = app.state.telemetry_state_store.read()
    assert state is not None
    assert state.last_daily_open_date is None


@dataclass
class FailingTelemetryRecorder:
    enabled: bool = True

    async def start(self) -> None:
        return None

    def record(self, _event: TelemetryEvent) -> None:
        raise RuntimeError("collector failure must stay private")

    async def shutdown(self, **_kwargs: Any) -> None:
        raise RuntimeError("collector shutdown failure")


def test_telemetry_failures_do_not_change_application_health_or_shutdown(
    tmp_path: Path,
) -> None:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    app = create_app(
        workspace_paths=workspace,
        security_state=_test_security(),
        telemetry_recorder=FailingTelemetryRecorder(),
        telemetry_clock=lambda: date(2026, 8, 27),
        enable_docs=False,
    )

    with TestClient(app) as client:
        assert client.get("/api/v1/health").status_code == 200


def test_default_business_services_share_the_telemetry_service(
    tmp_path: Path,
) -> None:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    recorder = RecordingTelemetryRecorder()
    app = create_app(
        workspace_paths=workspace,
        security_state=_test_security(),
        telemetry_recorder=recorder,
        enable_docs=False,
    )

    telemetry_service = app.state.telemetry_service
    assert telemetry_service is not None
    assert app.state.draft_service._telemetry is telemetry_service
    assert app.state.export_service._telemetry is telemetry_service
    assert app.state.generation_service._telemetry is telemetry_service
    assert (
        app.state.generation_service._orchestrator._telemetry
        is telemetry_service
    )
