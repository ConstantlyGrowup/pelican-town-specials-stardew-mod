from __future__ import annotations

import os
import sys
from collections.abc import Callable, Mapping
from enum import StrEnum
from threading import RLock
from typing import Protocol

from pydantic import SecretStr

from pelican_town_specials.domain.errors import AppError

CHAT_API_KEY_ENV_VAR = "PTS_OPENAI_CHAT_API_KEY"
IMAGE_API_KEY_ENV_VAR = "PTS_OPENAI_IMAGE_API_KEY"
LEGACY_API_KEY_ENV_VAR = "PTS_OPENAI_API_KEY"


class ProviderChannel(StrEnum):
    CHAT = "CHAT"
    IMAGE = "IMAGE"


_CHANNEL_VARIABLES = {
    ProviderChannel.CHAT: CHAT_API_KEY_ENV_VAR,
    ProviderChannel.IMAGE: IMAGE_API_KEY_ENV_VAR,
}


class ApiKeySource(StrEnum):
    ENVIRONMENT = "ENVIRONMENT"
    SESSION = "SESSION"
    NONE = "NONE"


SecretValue = SecretStr
EnvironmentReader = Callable[[str], str | None]


class EnvironmentAdapter(Protocol):
    def get_process(self, name: str) -> str | None: ...

    def set_process(self, name: str, value: str) -> None: ...

    def delete_process(self, name: str) -> None: ...

    def get_current_user(self, name: str) -> str | None: ...

    def set_current_user(self, name: str, value: str) -> None: ...

    def delete_current_user(self, name: str) -> None: ...


class WindowsEnvironmentAdapter:
    """Read and write process and current-user Windows environment values."""

    _user_environment_key = r"Environment"

    def get_process(self, name: str) -> str | None:
        return os.environ.get(name)

    def set_process(self, name: str, value: str) -> None:
        os.environ[name] = value

    def delete_process(self, name: str) -> None:
        os.environ.pop(name, None)

    def get_current_user(self, name: str) -> str | None:
        if sys.platform != "win32":
            return None
        import winreg

        try:
            with winreg.OpenKey(
                winreg.HKEY_CURRENT_USER,
                self._user_environment_key,
                0,
                winreg.KEY_READ,
            ) as key:
                value, _value_type = winreg.QueryValueEx(key, name)
                return value if isinstance(value, str) else None
        except FileNotFoundError:
            return None

    def set_current_user(self, name: str, value: str) -> None:
        if sys.platform != "win32":
            raise OSError("current-user environment persistence requires Windows")
        import winreg

        with winreg.CreateKeyEx(
            winreg.HKEY_CURRENT_USER,
            self._user_environment_key,
            0,
            winreg.KEY_SET_VALUE,
        ) as key:
            winreg.SetValueEx(key, name, 0, winreg.REG_SZ, value)
        self._broadcast_environment_change()

    def delete_current_user(self, name: str) -> None:
        if sys.platform != "win32":
            raise OSError("current-user environment persistence requires Windows")
        import winreg

        try:
            with winreg.OpenKey(
                winreg.HKEY_CURRENT_USER,
                self._user_environment_key,
                0,
                winreg.KEY_SET_VALUE,
            ) as key:
                try:
                    winreg.DeleteValue(key, name)
                except FileNotFoundError:
                    pass
            self._broadcast_environment_change()
        except FileNotFoundError:
            return

    @staticmethod
    def _broadcast_environment_change() -> None:
        if sys.platform != "win32":
            return
        import ctypes

        HWND_BROADCAST = 0xFFFF
        WM_SETTINGCHANGE = 0x001A
        SMTO_ABORTIFHUNG = 0x0002
        result = ctypes.c_ulong()
        ctypes.windll.user32.SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            0,
            "Environment",
            SMTO_ABORTIFHUNG,
            1000,
            ctypes.byref(result),
        )


class WindowsEnvironmentSecretStore:
    def __init__(
        self,
        adapter: EnvironmentAdapter | None = None,
        *,
        session_values: Mapping[ProviderChannel, SecretValue] | None = None,
    ) -> None:
        self._adapter = adapter or WindowsEnvironmentAdapter()
        self._session_values = dict(session_values or {})
        self._lock = RLock()

    def get_channel_api_key(self, channel: ProviderChannel) -> SecretValue | None:
        with self._lock:
            value, _ = self._resolve(channel)
            return value

    def get_channel_source(self, channel: ProviderChannel) -> ApiKeySource:
        with self._lock:
            _, source = self._resolve(channel)
            return source

    def set_channel_api_key(self, channel: ProviderChannel, value: SecretValue) -> None:
        plain_value = self._validated_value(value)
        with self._lock:
            self._update_environment(
                {_CHANNEL_VARIABLES[channel]: (plain_value, plain_value)},
                "无法保存本机配置，请检查当前用户权限。",
            )

    def copy_chat_key_to_image(self) -> None:
        with self._lock:
            key = self.get_channel_api_key(ProviderChannel.CHAT)
            if key is None:
                raise AppError(
                    code="PTS_PROVIDER_NOT_CONFIGURED",
                    message="请先保存对话与视觉通道的 API Key。",
                    http_status=422,
                    details={"channel": "chat"},
                    retryable=False,
                )
            self.set_channel_api_key(ProviderChannel.IMAGE, key)

    def delete_channel_api_key(self, channel: ProviderChannel) -> None:
        with self._lock:
            legacy = self._environment_values(LEGACY_API_KEY_ENV_VAR)
            changes: dict[str, tuple[str | None, str | None]] = {}
            if any(value and value.strip() for value in legacy):
                other = (
                    ProviderChannel.IMAGE
                    if channel is ProviderChannel.CHAT
                    else ProviderChannel.CHAT
                )
                other_name = _CHANNEL_VARIABLES[other]
                # Keep a key still inherited by the other channel in its
                # original scope before removing the shared fallback.
                process, user = self._environment_values(other_name)
                if not self._session_key(other) and not (user and user.strip()):
                    changes[other_name] = (
                        process if process and process.strip() else legacy[0],
                        legacy[1],
                    )
                changes[LEGACY_API_KEY_ENV_VAR] = (None, None)
            changes[_CHANNEL_VARIABLES[channel]] = (None, None)
            self._update_environment(
                changes, "无法删除本机配置，请检查当前用户权限。"
            )
            self._session_values.pop(channel, None)

    def _resolve(
        self, channel: ProviderChannel
    ) -> tuple[SecretValue | None, ApiKeySource]:
        value = self._first_environment_value(_CHANNEL_VARIABLES[channel])
        if value:
            return SecretStr(value), ApiKeySource.ENVIRONMENT
        session = self._session_key(channel)
        if session:
            return SecretStr(session), ApiKeySource.SESSION
        legacy = self._first_environment_value(LEGACY_API_KEY_ENV_VAR)
        if legacy:
            return SecretStr(legacy), ApiKeySource.ENVIRONMENT
        return None, ApiKeySource.NONE

    def _session_key(self, channel: ProviderChannel) -> str:
        session = self._session_values.get(channel)
        return session.get_secret_value().strip() if session is not None else ""

    def _first_environment_value(self, name: str) -> str:
        process = self._read_raw(self._adapter.get_process, name)
        if process and process.strip():
            return process.strip()
        user = self._read_raw(self._adapter.get_current_user, name)
        return user.strip() if user else ""

    def _environment_values(self, name: str) -> tuple[str | None, str | None]:
        return (
            self._read_raw(self._adapter.get_process, name),
            self._read_raw(self._adapter.get_current_user, name),
        )

    @staticmethod
    def _validated_value(value: SecretValue) -> str:
        plain_value = value.get_secret_value().strip()
        if not plain_value:
            raise AppError(
                code="PTS_INPUT_API_KEY_INVALID",
                message="API Key 不能为空。",
                http_status=422,
                details={},
                retryable=False,
            )
        return plain_value

    @classmethod
    def _read_raw(cls, reader: EnvironmentReader, name: str) -> str | None:
        try:
            value = reader(name)
        except Exception as exc:
            raise cls._storage_error("无法读取本机配置，请检查当前用户权限。") from exc
        return value if isinstance(value, str) else None

    def _update_environment(
        self, changes: Mapping[str, tuple[str | None, str | None]], message: str
    ) -> None:
        previous = {name: self._environment_values(name) for name in changes}
        applied: list[tuple[str, int, str | None]] = []
        try:
            for name, values in changes.items():
                for scope, (before, after) in enumerate(zip(previous[name], values)):
                    if before != after:
                        applied.append((name, scope, before))
                        self._write_environment(name, scope, after)
        except Exception as exc:
            for name, scope, before in reversed(applied):
                try:
                    self._write_environment(name, scope, before)
                except OSError:
                    continue
            raise self._storage_error(message) from exc

    def _write_environment(self, name: str, scope: int, value: str | None) -> None:
        if scope == 0:
            write = self._adapter.set_process
            delete = self._adapter.delete_process
        else:
            write = self._adapter.set_current_user
            delete = self._adapter.delete_current_user
        if value is None:
            delete(name)
        else:
            write(name, value)

    @staticmethod
    def _storage_error(message: str) -> AppError:
        return AppError(
            code="PTS_WORKSPACE_SECRET_STORE_UNAVAILABLE",
            message=message,
            http_status=500,
            details={},
            retryable=False,
        )
