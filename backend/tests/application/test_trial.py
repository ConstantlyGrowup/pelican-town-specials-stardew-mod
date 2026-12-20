"""TrialAccessService unit tests: enable/disable/status/reserve/limit/unavailable.

Covers T30-TRIAL-001 (trial status exposure), T30-TRIAL-002 (claim limit),
T30-TRIAL-003 (atomic concurrency), T30-TRIAL-004 (disable preserves claims),
T30-TRIAL-005 (missing key => unavailable).
"""

from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

import pytest
from backend.tests.generation.conftest import (
    _png_bytes,
    analysis_fixture,
    core_fixture,
)

from pelican_town_specials.application.trial import (
    TRIAL_CHAT_BASE_URL,
    TRIAL_CHAT_TIMEOUT_SECONDS,
    TRIAL_GENERATION_LIMIT,
    TRIAL_IMAGE_BASE_URL,
    TRIAL_IMAGE_MODEL,
    TRIAL_IMAGE_TIMEOUT_SECONDS,
    TRIAL_MAX_AUTOMATIC_RETRIES,
    TRIAL_TEXT_MODEL,
    TRIAL_VISION_MODEL,
    FileTrialKeyProvider,
    StaticSecretStore,
    TrialAccessService,
    TrialProviderPreference,
    TrialSafeGateway,
    TrialState,
)
from pelican_town_specials.domain.common import Language
from pelican_town_specials.domain.dish import DishAnalysis
from pelican_town_specials.domain.errors import AppError, recommended_action
from pelican_town_specials.persistence.secret_store import ApiKeySource, ProviderChannel
from pelican_town_specials.persistence.workspace import WorkspacePaths
from pelican_town_specials.providers.contracts import (
    AskGusDesignRequest,
    CanonicalIconComparisonRequest,
    CanonicalIconComparisonResponse,
    DishAnalysisRequest,
    GeneratedDishCore,
    GeneratedImage,
    ImageGenerationRequest,
    ImageMediaType,
    ImageOperation,
    IngredientVerifierCandidate,
    IngredientVerifierIngredient,
    IngredientVerifierRequest,
    IngredientVerifierResponse,
    IngredientVerifierSelection,
    ProviderImageInput,
)


def _service(
    tmp_path: Path, *, key: str | None = "sk-test-trial"
) -> tuple[TrialAccessService, WorkspacePaths]:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    service = TrialAccessService(workspace, key_provider=lambda _channel: key)
    return service, workspace


def test_initial_status_is_available_disabled_with_full_quota(tmp_path: Path) -> None:
    service, _ = _service(tmp_path)

    status = service.status()

    assert status.available is True
    assert status.enabled is False
    assert status.claimed_attempts == 0
    assert status.limit == TRIAL_GENERATION_LIMIT
    assert status.remaining == TRIAL_GENERATION_LIMIT
    assert status.provider_preference is TrialProviderPreference.TRIAL_FIRST


@pytest.mark.parametrize(("chat", "image"), [("test-chat", None), (None, "test-image")])
def test_trial_requires_both_channel_keys(
    tmp_path: Path, chat: str | None, image: str | None
) -> None:
    service = TrialAccessService(
        WorkspacePaths.create(tmp_path / "workspace"),
        key_provider={ProviderChannel.CHAT: chat, ProviderChannel.IMAGE: image}.get,
    )

    assert not service.status().available
    with pytest.raises(AppError) as raised:
        service.trial_secret_store()
    assert raised.value.code == "PTS_TRIAL_UNAVAILABLE"
    assert raised.value.details == {}





def test_status_surfaces_camel_case_fields(tmp_path: Path) -> None:
    service, _ = _service(tmp_path)
    attempt_id = uuid4()
    service.enable()
    assert service.reserve_attempt(attempt_id) is True
    assert service.commit_attempt(attempt_id) == TRIAL_GENERATION_LIMIT - 1

    payload = service.status().model_dump(by_alias=True, mode="json")

    assert payload == {
        "available": True,
        "enabled": True,
        "claimedAttempts": 1,
        "limit": TRIAL_GENERATION_LIMIT,
        "remaining": TRIAL_GENERATION_LIMIT - 1,
        "providerPreference": "TRIAL_FIRST",
    }


def test_enable_returns_enabled_status_and_persists(tmp_path: Path) -> None:
    service, workspace = _service(tmp_path)

    status = service.enable()

    assert status.enabled is True
    assert status.available is True

    reloaded = TrialAccessService(workspace, key_provider=lambda _channel: "sk-test-trial")
    assert reloaded.status().enabled is True


def test_state_persists_claimed_attempts_across_instances(tmp_path: Path) -> None:
    service, workspace = _service(tmp_path)
    attempt_id = uuid4()
    service.enable()
    assert service.reserve_attempt(attempt_id) is True
    assert service.commit_attempt(attempt_id) == TRIAL_GENERATION_LIMIT - 1

    reloaded = TrialAccessService(workspace, key_provider=lambda _channel: "sk-test-trial")

    status = reloaded.status()
    assert status.enabled is True
    assert status.claimed_attempts == 1
    assert status.remaining == TRIAL_GENERATION_LIMIT - 1


def test_claim_attempt_increments_until_limit_then_false(tmp_path: Path) -> None:
    service, _ = _service(tmp_path)
    service.enable()

    for _ in range(TRIAL_GENERATION_LIMIT):
        assert service.claim_attempt() is True
    assert service.claim_attempt() is False

    status = service.status()
    assert status.claimed_attempts == TRIAL_GENERATION_LIMIT
    assert status.remaining == 0
    # R-07: enabled stays true after exhaustion; the precise limit error is
    # raised by the orchestrator before any provider call.
    assert status.enabled is True
    assert service.is_active() is True


def test_reserve_commit_release_are_idempotent_and_commit_is_a_fixed_snapshot(
    tmp_path: Path,
) -> None:
    service, _ = _service(tmp_path)
    service.enable()
    attempt_id = uuid4()

    assert service.reserve_attempt(attempt_id) is True
    assert service.reserve_attempt(attempt_id) is True
    assert service.status().claimed_attempts == 0
    assert service.status().remaining == TRIAL_GENERATION_LIMIT

    assert service.commit_attempt(attempt_id) == TRIAL_GENERATION_LIMIT - 1
    assert service.commit_attempt(attempt_id) == TRIAL_GENERATION_LIMIT - 1
    assert service.status().claimed_attempts == 1
    assert service.status().remaining == TRIAL_GENERATION_LIMIT - 1

    # A committed attempt cannot be refunded, even when release is retried.
    assert service.release_attempt(attempt_id) is False
    assert service.release_attempt(attempt_id) is False
    assert service.status().claimed_attempts == 1
    assert service.status().remaining == TRIAL_GENERATION_LIMIT - 1





def test_trial_state_personal_preference_round_trips_through_public_status(
    tmp_path: Path,
) -> None:
    service, workspace = _service(tmp_path)
    state = TrialState(provider_preference=TrialProviderPreference.PERSONAL)
    payload = state.model_dump(by_alias=True, mode="json")

    parsed = TrialState.model_validate(payload)
    service.state_path.write_text(json.dumps(payload), encoding="utf-8")
    reloaded = TrialAccessService(workspace, key_provider=lambda _channel: "sk-test-trial")

    assert parsed.provider_preference is TrialProviderPreference.PERSONAL
    assert reloaded._state.provider_preference is TrialProviderPreference.PERSONAL
    assert (
        reloaded.status().provider_preference
        is TrialProviderPreference.PERSONAL
    )
    assert reloaded.status().model_dump(by_alias=True)["providerPreference"] == "PERSONAL"


def test_set_preference_persists_without_changing_quota(tmp_path: Path) -> None:
    service, workspace = _service(tmp_path)
    service.enable()
    assert service.claim_attempt() is True
    before = service.status()

    personal = service.set_preference(TrialProviderPreference.PERSONAL)

    assert personal.provider_preference is TrialProviderPreference.PERSONAL
    assert personal.claimed_attempts == before.claimed_attempts
    assert personal.remaining == before.remaining
    reloaded = TrialAccessService(workspace, key_provider=lambda _channel: "sk-test-trial")
    assert reloaded.preference() is TrialProviderPreference.PERSONAL
    assert reloaded.status().claimed_attempts == before.claimed_attempts
    assert reloaded.status().remaining == before.remaining

    switched_back = reloaded.set_preference(TrialProviderPreference.TRIAL_FIRST)
    assert switched_back.provider_preference is TrialProviderPreference.TRIAL_FIRST
    assert switched_back.claimed_attempts == before.claimed_attempts
    assert switched_back.remaining == before.remaining


def test_enable_explicit_trial_resets_preference_without_changing_quota(
    tmp_path: Path,
) -> None:
    service, _ = _service(tmp_path)
    service.set_preference(TrialProviderPreference.PERSONAL)
    assert service.claim_attempt() is True

    status = service.enable()

    assert status.provider_preference is TrialProviderPreference.TRIAL_FIRST
    assert status.claimed_attempts == 1
    assert status.remaining == TRIAL_GENERATION_LIMIT - 1


def test_reloading_clears_unconfirmed_reservations(tmp_path: Path) -> None:
    service, workspace = _service(tmp_path)
    attempt_id = uuid4()
    assert service.reserve_attempt(attempt_id) is True
    assert service.status().claimed_attempts == 0

    reloaded = TrialAccessService(workspace, key_provider=lambda _channel: "sk-test-trial")

    assert reloaded.status().claimed_attempts == 0
    assert reloaded.status().remaining == TRIAL_GENERATION_LIMIT
    payload = json.loads(reloaded.state_path.read_text(encoding="utf-8"))
    assert payload["reservations"] == []


def test_concurrent_reservations_never_exceed_unconsumed_limit(tmp_path: Path) -> None:
    service, _ = _service(tmp_path)
    attempt_ids = [uuid4() for _ in range(20)]

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(service.reserve_attempt, attempt_ids))

    assert results.count(True) == TRIAL_GENERATION_LIMIT
    assert results.count(False) == len(attempt_ids) - TRIAL_GENERATION_LIMIT
    assert service.status().claimed_attempts == 0
    assert service.status().remaining == TRIAL_GENERATION_LIMIT

    for attempt_id, reserved in zip(attempt_ids, results, strict=True):
        if reserved:
            assert service.release_attempt(attempt_id) is True


def test_is_active_reflects_enabled(tmp_path: Path) -> None:
    service, _ = _service(tmp_path)

    assert service.is_active() is False
    service.enable()
    assert service.is_active() is True
    service.disable()
    assert service.is_active() is False


def test_trial_opportunity_true_when_available_and_fresh(tmp_path: Path) -> None:
    """R-09: a fresh (not yet opted-in) trial still offers an opportunity.

    ``trial_opportunity`` deliberately does not require ``enabled`` so a
    configured user can burn the free allowance without clicking opt-in.
    """
    service, _ = _service(tmp_path)

    assert service.trial_opportunity() is True



def test_trial_opportunity_false_when_exhausted(tmp_path: Path) -> None:
    service, _ = _service(tmp_path)
    service.enable()
    for _ in range(TRIAL_GENERATION_LIMIT):
        assert service.claim_attempt() is True

    assert service.trial_opportunity() is False
    assert service.status().remaining == 0


def test_trial_opportunity_false_when_key_missing(tmp_path: Path) -> None:
    service, _ = _service(tmp_path, key=None)

    assert service.trial_opportunity() is False


def test_disable_is_idempotent_and_preserves_claimed(tmp_path: Path) -> None:
    service, _ = _service(tmp_path)
    service.enable()
    service.claim_attempt()

    status = service.disable()
    assert status.enabled is False
    # Second disable is a no-op and must not raise.
    second_status = service.disable()
    assert second_status.enabled is False
    assert second_status.claimed_attempts == 1


def test_status_reports_unavailable_when_key_missing(tmp_path: Path) -> None:
    service, _ = _service(tmp_path, key=None)

    assert service.status().available is False
    assert service.available is False


def test_enable_raises_trial_unavailable_when_key_missing(tmp_path: Path) -> None:
    service, _ = _service(tmp_path, key=None)

    with pytest.raises(AppError) as raised:
        service.enable()

    assert raised.value.code == "PTS_TRIAL_UNAVAILABLE"
    assert raised.value.http_status == 409
    assert raised.value.retryable is False
    assert raised.value.details == {}


def test_concurrent_claims_never_exceed_limit(tmp_path: Path) -> None:
    service, _ = _service(tmp_path)
    service.enable()
    attempt_count = 20

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(
            pool.map(lambda _: service.claim_attempt(), range(attempt_count))
        )

    assert results.count(True) == TRIAL_GENERATION_LIMIT
    assert results.count(False) == attempt_count - TRIAL_GENERATION_LIMIT
    assert service.status().claimed_attempts == TRIAL_GENERATION_LIMIT
    assert service.status().remaining == 0


def test_corrupted_state_file_degrades_to_disabled(tmp_path: Path) -> None:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    service = TrialAccessService(workspace, key_provider=lambda _channel: "sk-test-trial")
    service.enable()
    # No backup exists yet (first write), so corrupting the main file forces
    # the loader to degrade to a fresh disabled state.
    service.state_path.write_text("{ not json", encoding="utf-8")

    reloaded = TrialAccessService(workspace, key_provider=lambda _channel: "sk-test-trial")

    status = reloaded.status()
    assert status.enabled is False
    assert status.claimed_attempts == 0
    assert status.remaining == TRIAL_GENERATION_LIMIT


def test_file_key_provider_reads_independent_channel_keys(tmp_path: Path) -> None:
    chat_path = tmp_path / "trial_chat_api_key.txt"
    chat_path.write_text("  trial-chat  \n", encoding="ascii")
    (tmp_path / "trial_image_api_key.txt").write_text("trial-image", encoding="ascii")
    provider = FileTrialKeyProvider(tmp_path)

    assert provider(ProviderChannel.CHAT) == "trial-chat"
    assert provider(ProviderChannel.IMAGE) == "trial-image"
    chat_path.write_text("changed", encoding="ascii")
    assert provider(ProviderChannel.CHAT) == "trial-chat"


def test_legacy_trial_key_is_used_only_when_both_channel_files_are_absent(
    tmp_path: Path,
) -> None:
    (tmp_path / "trial_api_key.txt").write_text("legacy-trial", encoding="ascii")
    provider = FileTrialKeyProvider(tmp_path)
    assert [provider(channel) for channel in ProviderChannel] == ["legacy-trial"] * 2

    (tmp_path / "trial_chat_api_key.txt").write_bytes(b"\xff")
    provider = FileTrialKeyProvider(tmp_path)
    assert all(provider(channel) is None for channel in ProviderChannel)


def test_static_secret_store_exposes_secret_and_environment_source() -> None:
    store = StaticSecretStore(chat_key="trial-chat", image_key="trial-image")

    assert store.get_channel_api_key(ProviderChannel.CHAT).get_secret_value() == "trial-chat"
    assert store.get_channel_api_key(ProviderChannel.IMAGE).get_secret_value() == "trial-image"
    assert all(store.get_channel_source(ch) is ApiKeySource.ENVIRONMENT for ch in ProviderChannel)


def test_trial_provider_settings_use_frozen_preset(tmp_path: Path) -> None:
    service, _ = _service(tmp_path)

    settings = service.trial_provider_settings()

    assert settings.chat_base_url == TRIAL_CHAT_BASE_URL
    assert settings.image_base_url == TRIAL_IMAGE_BASE_URL
    assert settings.vision_model == TRIAL_VISION_MODEL
    assert settings.text_model == TRIAL_TEXT_MODEL
    assert settings.image_model == TRIAL_IMAGE_MODEL
    assert settings.chat_timeout_seconds == TRIAL_CHAT_TIMEOUT_SECONDS
    assert settings.image_timeout_seconds == TRIAL_IMAGE_TIMEOUT_SECONDS
    assert settings.max_automatic_retries == TRIAL_MAX_AUTOMATIC_RETRIES


def test_trial_secret_store_is_static_and_environment_sourced(tmp_path: Path) -> None:
    service, _ = _service(tmp_path)

    store = service.trial_secret_store()

    for channel in ProviderChannel:
        value = store.get_channel_api_key(channel)
        assert value is not None and value.get_secret_value() == "sk-test-trial"
        assert store.get_channel_source(channel) is ApiKeySource.ENVIRONMENT


def test_trial_limit_error_code_and_recommended_action() -> None:
    error = AppError(
        code="PTS_TRIAL_LIMIT_REACHED",
        message="你已经达到试用额度，请配置自己的服务。",
        http_status=409,
        details={},
        retryable=False,
    )

    assert error.code == "PTS_TRIAL_LIMIT_REACHED"
    assert error.http_status == 409
    assert error.retryable is False
    assert recommended_action("PTS_TRIAL_LIMIT_REACHED") == "CHECK_LOCAL_CONFIGURATION"
    assert recommended_action("PTS_TRIAL_UNAVAILABLE") == "CHECK_LOCAL_CONFIGURATION"


# ---------------------------------------------------------------------------
# TrialSafeGateway (T30-TRIAL-001): provider internals must never reach the
# client on the trial path. The wrapper strips AppError details (which may echo
# the trial Base URL / model ID / key) while preserving the rest of the error;
# successful results and non-AppError exceptions pass through unchanged.
# ---------------------------------------------------------------------------

_METHODS = (
    "analyze_dish",
    "design_ask_gus",
    "verify_ingredient_candidates",
    "compare_canonical_icon",
    "generate_image",
)
_RESULT_ATTR = {
    "analyze_dish": "analyze_result",
    "design_ask_gus": "design_result",
    "verify_ingredient_candidates": "ingredient_verifier_result",
    "compare_canonical_icon": "comparison_result",
    "generate_image": "image_result",
}


class _StubGateway:
    """Deterministic ModelGateway stub with a configurable outcome per method."""

    def __init__(self) -> None:
        self.analyze_result: DishAnalysis | BaseException = analysis_fixture()
        self.design_result: GeneratedDishCore | BaseException = core_fixture()
        self.ingredient_verifier_result: IngredientVerifierResponse | BaseException = (
            IngredientVerifierResponse(
                items=[IngredientVerifierSelection(index=0, selectedItemId="tomato")]
            )
        )
        self.ingredient_verifier_calls = 0
        self.comparison_result: CanonicalIconComparisonResponse | BaseException = (
            CanonicalIconComparisonResponse(visualSimilarity=0.88)
        )
        self.image_result: GeneratedImage | BaseException = GeneratedImage(
            data=_png_bytes(), media_type=ImageMediaType.PNG
        )

    async def analyze_dish(
        self, request, *, json_only: bool = False
    ) -> DishAnalysis:
        if isinstance(self.analyze_result, BaseException):
            raise self.analyze_result
        return self.analyze_result

    async def design_ask_gus(
        self, request, *, json_only: bool = False
    ) -> GeneratedDishCore:
        if isinstance(self.design_result, BaseException):
            raise self.design_result
        return self.design_result

    async def verify_ingredient_candidates(
        self, request: IngredientVerifierRequest
    ) -> IngredientVerifierResponse:
        self.ingredient_verifier_calls += 1
        if isinstance(self.ingredient_verifier_result, BaseException):
            raise self.ingredient_verifier_result
        return self.ingredient_verifier_result

    async def compare_canonical_icon(
        self, request, *, json_only: bool = False
    ) -> CanonicalIconComparisonResponse:
        if isinstance(self.comparison_result, BaseException):
            raise self.comparison_result
        return self.comparison_result

    async def generate_image(self, request) -> GeneratedImage:
        if isinstance(self.image_result, BaseException):
            raise self.image_result
        return self.image_result


def _echoing_provider_error() -> AppError:
    """Provider error whose details echo the trial URL / model ID / key."""
    return AppError(
        code="PTS_PROVIDER_REQUEST_FAILED",
        message="Provider 返回了无法处理的响应。",
        http_status=502,
        details={
            "providerError": "https://totokens.cc/v1 gpt-5.6-terra sk-test-trial",
            "providerHttpStatus": 502,
        },
        retryable=True,
    )


def _set_result(stub: _StubGateway, method: str, result: object) -> None:
    setattr(stub, _RESULT_ATTR[method], result)


async def _invoke(gateway: TrialSafeGateway, method: str) -> object:
    if method == "analyze_dish":
        return await gateway.analyze_dish(
            DishAnalysisRequest(
                image=ProviderImageInput(
                    data=_png_bytes(), media_type=ImageMediaType.PNG
                ),
                language=Language.ZH_CN,
                request_id=uuid4(),
            )
        )
    if method == "design_ask_gus":
        return await gateway.design_ask_gus(
            AskGusDesignRequest(
                analysis=analysis_fixture(),
                language=Language.ZH_CN,
                request_id=uuid4(),
            )
        )
    if method == "verify_ingredient_candidates":
        return await gateway.verify_ingredient_candidates(
            IngredientVerifierRequest(
                dishName="番茄炒蛋",
                ingredients=[
                    IngredientVerifierIngredient(
                        index=0,
                        name="tomato",
                        candidates=[
                            IngredientVerifierCandidate(
                                itemId="tomato",
                                displayNameEn="Tomato",
                                displayNameZh="番茄",
                            )
                        ],
                    )
                ],
                requestId=uuid4(),
            )
        )
    if method == "compare_canonical_icon":
        return await gateway.compare_canonical_icon(
            CanonicalIconComparisonRequest(
                currentOriginal=ProviderImageInput(
                    data=_png_bytes(), media_type=ImageMediaType.PNG
                ),
                canonicalIconSource=ProviderImageInput(
                    data=_png_bytes(), media_type=ImageMediaType.PNG
                ),
                language=Language.ZH_CN,
                requestId=uuid4(),
            )
        )
    return await gateway.generate_image(
        ImageGenerationRequest(
            operation=ImageOperation.GENERATION,
            prompt="A dish icon",
            request_id=uuid4(),
        )
    )


async def test_trial_safe_gateway_strips_app_error_details() -> None:
    for method in _METHODS:
        stub = _StubGateway()
        _set_result(stub, method, _echoing_provider_error())
        gateway = TrialSafeGateway(stub)

        with pytest.raises(AppError) as raised:
            await _invoke(gateway, method)

        error = raised.value
        assert error.code == "PTS_PROVIDER_REQUEST_FAILED"
        assert error.message == "Provider 返回了无法处理的响应。"
        assert error.http_status == 502
        assert error.retryable is True
        assert error.details == {}
        assert "totokens.cc" not in str(error.details)
        assert "sk-test-trial" not in str(error.details)
        if method == "verify_ingredient_candidates":
            assert stub.ingredient_verifier_calls == 1


@pytest.mark.parametrize("method", ["analyze_dish", "generate_image"])
async def test_trial_safe_gateway_scrubs_both_channels_from_error_messages(method: str) -> None:
    sensitive_values = (
        "https://trial-chat.test/v1", "https://trial-image.test/v2",
        "trial-chat-model", "trial-image-model", "trial-chat-value", "trial-image-value",
    )
    stub = _StubGateway()
    _set_result(
        stub, method,
        AppError(
            code="PTS_PROVIDER_REQUEST_FAILED",
            message=" ".join(sensitive_values),
            http_status=502,
            details={"providerError": " ".join(sensitive_values)},
            retryable=True,
        ),
    )
    gateway = TrialSafeGateway(stub, sensitive_values=sensitive_values)

    with pytest.raises(AppError) as raised:
        await _invoke(gateway, method)

    assert raised.value.details == {}
    assert all(value not in raised.value.message for value in sensitive_values)
    assert raised.value.__cause__ is None


async def test_trial_safe_gateway_passes_results_through() -> None:
    for method in _METHODS:
        stub = _StubGateway()
        expected = getattr(stub, _RESULT_ATTR[method])
        gateway = TrialSafeGateway(stub)

        result = await _invoke(gateway, method)

        assert result is expected
        if method == "verify_ingredient_candidates":
            assert stub.ingredient_verifier_calls == 1


async def test_trial_safe_gateway_passes_non_app_errors_through() -> None:
    for method in _METHODS:
        stub = _StubGateway()
        inner_error = RuntimeError("boom")
        _set_result(stub, method, inner_error)
        gateway = TrialSafeGateway(stub)

        with pytest.raises(RuntimeError) as raised:
            await _invoke(gateway, method)

        assert raised.value is inner_error
        if method == "verify_ingredient_candidates":
            assert stub.ingredient_verifier_calls == 1


def test_public_trial_preset_uses_new_models_and_two_attempts(
    tmp_path: Path,
) -> None:
    service, _ = _service(tmp_path)

    status = service.status()
    settings = service.trial_provider_settings()

    assert TRIAL_GENERATION_LIMIT == 2
    assert status.limit == 2
    assert status.remaining == 2
    assert settings.image_model == "gpt-image-2.6"
    assert settings.vision_model == settings.text_model == "gpt-6.2-sol"
    assert settings.chat_base_url == settings.image_base_url == "https://totokens.cc/v1"
    assert json.loads(json.dumps(TrialState().model_dump(by_alias=True)))["schemaVersion"] == 5


def _write_state(service: TrialAccessService, payload: dict[str, object]) -> None:
    service.state_path.write_text(json.dumps(payload), encoding="utf-8")


@pytest.mark.parametrize(
    ("payload", "expected_remaining"),
    [
        # v1 granted 2 attempts.
        ({"schemaVersion": 1, "enabled": True, "claimedAttempts": 0}, 2),
        ({"schemaVersion": 1, "enabled": True, "claimedAttempts": 1}, 1),
        ({"schemaVersion": 1, "enabled": True, "claimedAttempts": 2}, 0),
        # v2 and v3 granted 5 attempts.
        ({"schemaVersion": 2, "enabled": True, "consumedAttempts": 0}, 2),
        ({"schemaVersion": 2, "enabled": True, "consumedAttempts": 3}, 2),
        ({"schemaVersion": 2, "enabled": True, "consumedAttempts": 5}, 0),
        ({"schemaVersion": 3, "enabled": True, "consumedAttempts": 0}, 2),
        ({"schemaVersion": 3, "enabled": True, "consumedAttempts": 4}, 1),
        ({"schemaVersion": 3, "enabled": True, "consumedAttempts": 5}, 0),
        ({"schemaVersion": 3, "enabled": True, "consumedAttempts": 9}, 0),
    ],
)
def test_legacy_trial_state_migrates_to_v5_with_at_most_two_remaining(
    tmp_path: Path, payload: dict[str, object], expected_remaining: int
) -> None:
    service, workspace = _service(tmp_path)
    _write_state(service, payload)

    migrated = TrialAccessService(workspace, key_provider=lambda _channel: "sk-test-trial")

    status = migrated.status()
    assert status.enabled is True
    assert status.limit == 2
    assert status.remaining == expected_remaining
    stored = json.loads(migrated.state_path.read_text(encoding="utf-8"))
    assert stored["schemaVersion"] == 5
    assert stored["consumedAttempts"] == 2 - expected_remaining
    assert stored["reservations"] == []

    # A second start reads v5 as-is: no reset, no rewrite.
    before = migrated.state_path.read_bytes()
    again = TrialAccessService(workspace, key_provider=lambda _channel: "sk-test-trial")
    assert again.status().remaining == expected_remaining
    assert again.state_path.read_bytes() == before


@pytest.mark.parametrize("snake_case", [False, True])
def test_v2_and_v3_migration_keeps_preference_and_clears_reservations(
    tmp_path: Path, snake_case: bool
) -> None:
    service, workspace = _service(tmp_path)
    committed_id = str(uuid4())
    payload: dict[str, object] = (
        {
            "schema_version": 2,
            "enabled": True,
            "consumed_attempts": 2,
            "reservations": [str(uuid4())],
            "committed_attempts": {committed_id: 3},
            "provider_preference": "PERSONAL",
        }
        if snake_case
        else {
            "schemaVersion": 3,
            "enabled": True,
            "consumedAttempts": 2,
            "reservations": [str(uuid4())],
            "committedAttempts": {committed_id: 3},
            "providerPreference": "PERSONAL",
        }
    )
    _write_state(service, payload)

    reloaded = TrialAccessService(workspace, key_provider=lambda _channel: "sk-test-trial")

    status = reloaded.status()
    assert status.provider_preference is TrialProviderPreference.PERSONAL
    assert status.remaining == 2
    assert json.loads(reloaded.state_path.read_text(encoding="utf-8")) == {
        "committedAttempts": {committed_id: 2},
        "consumedAttempts": 0,
        "enabled": True,
        "providerPreference": "PERSONAL",
        "reservations": [],
        "schemaVersion": 5,
        "bonusAttempts": 0,
        "bonusGrants": [],
    }


@pytest.mark.parametrize(("consumed", "remaining"), [(0, 2), (1, 1), (9, 0)])
def test_v4_migration_preserves_consumption_and_snapshots(tmp_path: Path, consumed: int, remaining: int) -> None:
    service, workspace = _service(tmp_path)
    before = uuid4()
    commits = {str(before): 0} if consumed else {}
    _write_state(service, {
        "schemaVersion": 4, "enabled": True, "providerPreference": "PERSONAL",
        "consumedAttempts": consumed, "reservations": [str(uuid4())], "committedAttempts": commits,
    })
    migrated = TrialAccessService(workspace, key_provider=lambda _: None)
    assert migrated.status().remaining == remaining
    assert migrated.status().enabled
    assert migrated.preference() is TrialProviderPreference.PERSONAL
    payload = json.loads(service.state_path.read_bytes())
    assert payload["schemaVersion"] == 5 and payload["reservations"] == []
    assert payload["committedAttempts"] == commits
    assert payload["bonusGrants"] == [] and payload["bonusAttempts"] == 0


def test_bonus_is_durable_and_can_be_spent_only_once(tmp_path: Path) -> None:
    service, workspace = _service(tmp_path)
    assert service.claim_attempt()
    first, second = uuid4(), uuid4()
    assert service.reserve_attempt(first)
    assert not service.reserve_attempt(second)
    assert service.release_attempt(first)
    assert service.reserve_attempt(second)
    assert service.commit_attempt(second) == 0
    assert not service.trial_opportunity()
    grant = "achievement:pelican_town_thank_you"
    assert service.grant_bonus_attempt(grant)
    assert not service.grant_bonus_attempt(grant)
    assert service.commit_attempt(second) == 0
    assert service.trial_opportunity()
    again = TrialAccessService(workspace, key_provider=lambda _: "fixture")
    assert not again.grant_bonus_attempt(grant)
    assert (again.status().limit, again.status().remaining) == (3, 1)
    assert again.claim_attempt() and not again.claim_attempt()
    assert again.status().remaining == 0
