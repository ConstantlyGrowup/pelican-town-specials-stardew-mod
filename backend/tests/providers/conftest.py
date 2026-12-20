"""Provider test fixtures: fake secret store, injectable sleep, respx."""

from __future__ import annotations

import pytest

from pelican_town_specials.application.settings import ProviderSettings
from pelican_town_specials.persistence.secret_store import (
    ApiKeySource,
    ProviderChannel,
    SecretValue,
)
from pelican_town_specials.providers import OpenAICompatibleGateway


class FakeSecretStore:
    def __init__(
        self, key: str = "sk-test-key", *, image_key: str | None = None
    ) -> None:
        self._keys = {ProviderChannel.CHAT: key, ProviderChannel.IMAGE: image_key or key}

    def get_channel_api_key(self, channel: ProviderChannel) -> SecretValue:
        return SecretValue(self._keys[channel])

    def get_channel_source(self, channel: ProviderChannel) -> ApiKeySource:
        return ApiKeySource.ENVIRONMENT


async def _noop_sleep(delay: float) -> None:
    del delay


@pytest.fixture
def settings() -> ProviderSettings:
    return ProviderSettings(
        chatBaseUrl="https://yibuapi.com/v1",
        imageBaseUrl="https://yibuapi.com/v1",
        visionModel="vision-model",
        textModel="text-model",
        imageModel="image-model",
        chatTimeoutSeconds=60,
        imageTimeoutSeconds=90,
        maxAutomaticRetries=2,
    )


@pytest.fixture
def gateway(settings: ProviderSettings) -> OpenAICompatibleGateway:
    return OpenAICompatibleGateway(
        settings=settings,
        secret_store=FakeSecretStore(),
        sleep=_noop_sleep,
    )
