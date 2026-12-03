from __future__ import annotations

from dataclasses import dataclass, field
from uuid import uuid4

import pytest
from pydantic import SecretStr

from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.persistence.secret_store import (
    CHAT_API_KEY_ENV_VAR,
    IMAGE_API_KEY_ENV_VAR,
    LEGACY_API_KEY_ENV_VAR,
    ApiKeySource,
    ProviderChannel,
    WindowsEnvironmentSecretStore,
)


def _memory_secret() -> str:
    return "memory-only-" + str(uuid4())


@dataclass
class FakeEnvironmentAdapter:
    process: dict[str, str] = field(default_factory=dict)
    current_user: dict[str, str] = field(default_factory=dict)
    fail_on: str | None = None

    def get_process(self, name: str) -> str | None:
        return self.process.get(name)

    def set_process(self, name: str, value: str) -> None:
        self._fail_if_requested("set_process")
        self.process[name] = value

    def delete_process(self, name: str) -> None:
        self._fail_if_requested("delete_process")
        self.process.pop(name, None)

    def get_current_user(self, name: str) -> str | None:
        return self.current_user.get(name)

    def set_current_user(self, name: str, value: str) -> None:
        self._fail_if_requested("set_current_user")
        self.current_user[name] = value

    def delete_current_user(self, name: str) -> None:
        self._fail_if_requested("delete_current_user")
        self.current_user.pop(name, None)

    def _fail_if_requested(self, operation: str) -> None:
        if self.fail_on == operation:
            raise OSError("simulated environment failure")


def test_get_prefers_process_value_over_current_user_value() -> None:
    process_value = _memory_secret()
    user_value = _memory_secret()
    adapter = FakeEnvironmentAdapter(
        process={CHAT_API_KEY_ENV_VAR: process_value},
        current_user={CHAT_API_KEY_ENV_VAR: user_value},
    )
    store = WindowsEnvironmentSecretStore(adapter)

    result = store.get_channel_api_key(ProviderChannel.CHAT)

    assert result is not None
    assert result.get_secret_value() == process_value
    assert str(result) == "**********"
    assert store.get_channel_source(ProviderChannel.CHAT) is ApiKeySource.ENVIRONMENT


def test_get_falls_back_to_current_user_and_ignores_blank_values() -> None:
    user_value = _memory_secret()
    adapter = FakeEnvironmentAdapter(
        process={CHAT_API_KEY_ENV_VAR: "  \t"},
        current_user={CHAT_API_KEY_ENV_VAR: user_value},
    )
    store = WindowsEnvironmentSecretStore(adapter)

    result = store.get_channel_api_key(ProviderChannel.CHAT)

    assert result is not None
    assert result.get_secret_value() == user_value
    assert store.get_channel_source(ProviderChannel.CHAT) is ApiKeySource.ENVIRONMENT

    adapter.current_user[CHAT_API_KEY_ENV_VAR] = "\n"
    assert store.get_channel_api_key(ProviderChannel.CHAT) is None
    assert store.get_channel_source(ProviderChannel.CHAT) is ApiKeySource.NONE


def test_set_writes_current_user_and_process_for_immediate_reads() -> None:
    value = _memory_secret()
    adapter = FakeEnvironmentAdapter()
    store = WindowsEnvironmentSecretStore(adapter)

    store.set_channel_api_key(ProviderChannel.CHAT, SecretStr(value))

    assert adapter.current_user[CHAT_API_KEY_ENV_VAR] == value
    assert adapter.process[CHAT_API_KEY_ENV_VAR] == value
    assert store.get_channel_api_key(ProviderChannel.CHAT) is not None
    assert store.get_channel_api_key(ProviderChannel.CHAT).get_secret_value() == value  # type: ignore[union-attr]


def test_set_replaces_existing_values_in_both_stores() -> None:
    old_value = _memory_secret()
    new_value = _memory_secret()
    adapter = FakeEnvironmentAdapter(
        process={CHAT_API_KEY_ENV_VAR: old_value},
        current_user={CHAT_API_KEY_ENV_VAR: old_value},
    )
    store = WindowsEnvironmentSecretStore(adapter)

    store.set_channel_api_key(ProviderChannel.CHAT, SecretStr(new_value))

    assert adapter.process[CHAT_API_KEY_ENV_VAR] == new_value
    assert adapter.current_user[CHAT_API_KEY_ENV_VAR] == new_value


def test_delete_clears_current_user_and_process() -> None:
    value = _memory_secret()
    adapter = FakeEnvironmentAdapter(
        process={CHAT_API_KEY_ENV_VAR: value},
        current_user={CHAT_API_KEY_ENV_VAR: value},
    )
    store = WindowsEnvironmentSecretStore(adapter)

    store.delete_channel_api_key(ProviderChannel.CHAT)

    assert CHAT_API_KEY_ENV_VAR not in adapter.process
    assert CHAT_API_KEY_ENV_VAR not in adapter.current_user
    assert store.get_channel_api_key(ProviderChannel.CHAT) is None
    assert store.get_channel_source(ProviderChannel.CHAT) is ApiKeySource.NONE


def test_environment_failures_become_safe_app_errors() -> None:
    value = _memory_secret()
    adapter = FakeEnvironmentAdapter(fail_on="set_current_user")
    store = WindowsEnvironmentSecretStore(adapter)

    with pytest.raises(AppError) as exc_info:
        store.set_channel_api_key(ProviderChannel.CHAT, SecretStr(value))

    error = exc_info.value
    assert error.code == "PTS_WORKSPACE_SECRET_STORE_UNAVAILABLE"
    assert error.http_status == 500
    assert error.details == {}
    assert value not in str(error)
    assert value not in repr(error)


def test_fake_adapter_keeps_registry_isolated_on_non_windows() -> None:
    adapter = FakeEnvironmentAdapter()
    store = WindowsEnvironmentSecretStore(adapter)

    store.set_channel_api_key(ProviderChannel.CHAT, SecretStr(_memory_secret()))

    assert adapter.current_user
    assert adapter.process


def test_channel_key_prefers_new_values_then_session_then_legacy() -> None:
    adapter = FakeEnvironmentAdapter(
        process={CHAT_API_KEY_ENV_VAR: "chat-process", LEGACY_API_KEY_ENV_VAR: "legacy-process"},
        current_user={CHAT_API_KEY_ENV_VAR: "chat-user", LEGACY_API_KEY_ENV_VAR: "legacy-user"},
    )
    store = WindowsEnvironmentSecretStore(
        adapter, session_values={ProviderChannel.CHAT: SecretStr("chat-session")}
    )

    def assert_chat(value: str, source: ApiKeySource) -> None:
        assert store.get_channel_api_key(ProviderChannel.CHAT) == SecretStr(value)
        assert store.get_channel_source(ProviderChannel.CHAT) is source

    assert_chat("chat-process", ApiKeySource.ENVIRONMENT)
    adapter.process.pop(CHAT_API_KEY_ENV_VAR)
    assert_chat("chat-user", ApiKeySource.ENVIRONMENT)
    adapter.current_user.pop(CHAT_API_KEY_ENV_VAR)
    assert_chat("chat-session", ApiKeySource.SESSION)
    assert store.get_channel_api_key(ProviderChannel.IMAGE) == SecretStr("legacy-process")
    adapter.process.pop(LEGACY_API_KEY_ENV_VAR)
    assert store.get_channel_api_key(ProviderChannel.IMAGE) == SecretStr("legacy-user")


@pytest.mark.parametrize(("edited", "other"), [
    (ProviderChannel.CHAT, ProviderChannel.IMAGE),
    (ProviderChannel.IMAGE, ProviderChannel.CHAT),
])
def test_edit_and_delete_legacy_key_isolated_by_channel(
    edited: ProviderChannel, other: ProviderChannel
) -> None:
    adapter = FakeEnvironmentAdapter(
        process={LEGACY_API_KEY_ENV_VAR: "shared-process"},
        current_user={LEGACY_API_KEY_ENV_VAR: "shared-user"},
    )
    store = WindowsEnvironmentSecretStore(adapter)
    assert store.get_channel_api_key(edited) == store.get_channel_api_key(other)

    store.set_channel_api_key(edited, SecretStr("replacement"))
    assert store.get_channel_api_key(edited) == SecretStr("replacement")
    assert store.get_channel_api_key(other) == SecretStr("shared-process")
    store.delete_channel_api_key(edited)

    assert store.get_channel_api_key(edited) is None
    assert store.get_channel_source(edited) is ApiKeySource.NONE
    assert store.get_channel_api_key(other) == SecretStr("shared-process")
    assert LEGACY_API_KEY_ENV_VAR not in adapter.process
    assert LEGACY_API_KEY_ENV_VAR not in adapter.current_user

    # A new session sees the migrated Windows user value only on the other channel.
    adapter.process.clear()
    reloaded = WindowsEnvironmentSecretStore(adapter)
    assert reloaded.get_channel_api_key(edited) is None
    assert reloaded.get_channel_api_key(other) == SecretStr("shared-user")
    reloaded.delete_channel_api_key(other)
    assert not adapter.current_user


def test_deleting_directly_after_upgrade_preserves_existing_other_key() -> None:
    adapter = FakeEnvironmentAdapter(
        current_user={
            IMAGE_API_KEY_ENV_VAR: "dedicated-image",
            LEGACY_API_KEY_ENV_VAR: "shared-user",
        },
    )
    store = WindowsEnvironmentSecretStore(adapter)

    store.delete_channel_api_key(ProviderChannel.CHAT)

    assert store.get_channel_api_key(ProviderChannel.CHAT) is None
    assert store.get_channel_api_key(ProviderChannel.IMAGE) == SecretStr("dedicated-image")
