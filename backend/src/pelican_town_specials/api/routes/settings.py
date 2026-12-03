from __future__ import annotations

from typing import Literal, Protocol, cast

from fastapi import APIRouter, Request
from pydantic import SecretStr, field_validator

from pelican_town_specials.application.settings import (
    ProviderSettingsService,
    ProviderSettingsUpdate,
    ProviderSettingsView,
    SecretStore,
)
from pelican_town_specials.application.trial import (
    TrialAccessService,
    TrialProviderPreference,
    TrialStatus,
)
from pelican_town_specials.domain.common import StrictModel
from pelican_town_specials.persistence.secret_store import (
    ApiKeySource,
    ProviderChannel,
    SecretValue,
)

router = APIRouter()


class ProviderKeyStore(SecretStore, Protocol):
    def set_channel_api_key(self, channel: ProviderChannel, value: SecretValue) -> None: ...

    def delete_channel_api_key(self, channel: ProviderChannel) -> None: ...

    def copy_chat_key_to_image(self) -> None: ...


class ProviderKeyUpdate(StrictModel):
    api_key: SecretStr


class ProviderKeyStatus(StrictModel):
    api_key_configured: bool
    api_key_source: ApiKeySource


class TrialPreferenceUpdate(StrictModel):
    mode: TrialProviderPreference

    @field_validator("mode", mode="before")
    @classmethod
    def _validate_mode(cls, value: object) -> TrialProviderPreference:
        if isinstance(value, TrialProviderPreference):
            return value
        try:
            return TrialProviderPreference(value)
        except (TypeError, ValueError) as exc:
            raise ValueError("mode must be TRIAL_FIRST or PERSONAL") from exc


def _settings_service(request: Request) -> ProviderSettingsService:
    return cast(ProviderSettingsService, request.app.state.provider_settings_service)


def _secret_store(request: Request) -> ProviderKeyStore:
    return cast(ProviderKeyStore, request.app.state.secret_store)


def _trial_service(request: Request) -> TrialAccessService:
    return cast(TrialAccessService, request.app.state.trial_service)


def _key_status(
    secret_store: ProviderKeyStore, channel: ProviderChannel
) -> ProviderKeyStatus:
    source = secret_store.get_channel_source(channel)
    return ProviderKeyStatus(
        api_key_configured=source is not ApiKeySource.NONE,
        api_key_source=source,
    )


@router.get(
    "/settings/provider",
    response_model=ProviderSettingsView,
    response_model_by_alias=True,
)
def get_provider_settings(request: Request) -> ProviderSettingsView:
    return _settings_service(request).get_provider_settings()


@router.put(
    "/settings/provider",
    response_model=ProviderSettingsView,
    response_model_by_alias=True,
)
def put_provider_settings(
    settings: ProviderSettingsUpdate,
    request: Request,
) -> ProviderSettingsView:
    saved = _settings_service(request).save_provider_settings(settings)
    # R-05: saving personal provider settings auto-exits trial mode.
    _trial_service(request).disable()
    return saved


@router.put(
    "/settings/provider/keys/{channel}",
    response_model=ProviderKeyStatus,
    response_model_by_alias=True,
)
def put_provider_key(
    channel: Literal["chat", "image"],
    update: ProviderKeyUpdate,
    request: Request,
) -> ProviderKeyStatus:
    secret_store = _secret_store(request)
    provider_channel = ProviderChannel(channel.upper())
    secret_store.set_channel_api_key(provider_channel, update.api_key)
    # R-05: saving an API key auto-exits trial mode.
    _trial_service(request).disable()
    return _key_status(secret_store, provider_channel)


@router.post(
    "/settings/provider/keys/image/reuse-chat",
    response_model=ProviderKeyStatus,
    response_model_by_alias=True,
)
def reuse_chat_provider_key(request: Request) -> ProviderKeyStatus:
    secret_store = _secret_store(request)
    secret_store.copy_chat_key_to_image()
    _trial_service(request).disable()
    return _key_status(secret_store, ProviderChannel.IMAGE)


@router.delete(
    "/settings/provider/keys/{channel}",
    response_model=ProviderKeyStatus,
    response_model_by_alias=True,
)
def delete_provider_key(
    channel: Literal["chat", "image"], request: Request
) -> ProviderKeyStatus:
    secret_store = _secret_store(request)
    provider_channel = ProviderChannel(channel.upper())
    secret_store.delete_channel_api_key(provider_channel)
    return _key_status(secret_store, provider_channel)


@router.get(
    "/settings/provider/trial",
    response_model=TrialStatus,
    response_model_by_alias=True,
)
def get_trial_status(request: Request) -> TrialStatus:
    return _trial_service(request).status()


@router.put(
    "/settings/provider/trial/preference",
    response_model=TrialStatus,
    response_model_by_alias=True,
)
def put_trial_preference(
    update: TrialPreferenceUpdate,
    request: Request,
) -> TrialStatus:
    return _trial_service(request).set_preference(update.mode)


@router.post(
    "/settings/provider/trial",
    response_model=TrialStatus,
    response_model_by_alias=True,
)
def enable_trial(request: Request) -> TrialStatus:
    return _trial_service(request).enable()


@router.delete(
    "/settings/provider/trial",
    response_model=TrialStatus,
    response_model_by_alias=True,
)
def disable_trial(request: Request) -> TrialStatus:
    return _trial_service(request).disable()
