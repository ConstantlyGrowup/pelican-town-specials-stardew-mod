from __future__ import annotations

import secrets
from collections.abc import Callable
from threading import Lock
from time import monotonic
from typing import Annotated, cast

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel

from pelican_town_specials.api.security import (
    Clock,
    SecurityState,
    SessionCredentials,
    require_mutation_security,
)
from pelican_town_specials.domain.errors import AppError

router = APIRouter(prefix="/app")

_IDLE_TIMEOUT_SECONDS = 600.0
LAUNCHER_TOKEN_HEADER = "X-PTS-Launcher-Token"


class ActivityTracker:
    def __init__(
        self,
        *,
        clock: Clock = monotonic,
        shutdown_callback: Callable[[], None] | None = None,
        poll_interval_seconds: float = 1.0,
        activate_callback: Callable[[], bool] | None = None,
        launcher_token: str | None = None,
    ) -> None:
        self._clock = clock
        self._shutdown_callback = shutdown_callback
        self._activate_callback = activate_callback
        self._launcher_token = launcher_token
        if poll_interval_seconds <= 0:
            raise ValueError("poll_interval_seconds must be positive")
        self._poll_interval_seconds = poll_interval_seconds
        self._lock = Lock()
        self._last_activity_at = clock()
        self._is_busy = False
        self.shutdown_requested = False

    def touch(self, session_id: str, now: float | None = None) -> None:
        del session_id
        with self._lock:
            self._last_activity_at = self._current_time(now)

    def set_busy(self, is_busy: bool) -> None:
        with self._lock:
            self._is_busy = is_busy

    def should_shutdown(self, now: float | None = None) -> bool:
        with self._lock:
            idle_for = self._current_time(now) - self._last_activity_at
            return not self._is_busy and idle_for >= _IDLE_TIMEOUT_SECONDS

    def request_shutdown(self) -> None:
        callback: Callable[[], None] | None
        with self._lock:
            if self.shutdown_requested:
                return
            self.shutdown_requested = True
            callback = self._shutdown_callback
        if callback is not None:
            callback()

    def is_launcher_token(self, token: str | None) -> bool:
        """True when ``token`` matches the secret the owning launcher issued."""
        if self._launcher_token is None or token is None:
            return False
        return secrets.compare_digest(token, self._launcher_token)

    def request_activation(self) -> bool:
        """Ask the owning launcher to restore and focus its desktop window."""
        if self._activate_callback is None:
            return False
        return self._activate_callback()

    def _current_time(self, now: float | None) -> float:
        return self._clock() if now is None else now

    @property
    def has_shutdown_callback(self) -> bool:
        return self._shutdown_callback is not None

    @property
    def poll_interval_seconds(self) -> float:
        return self._poll_interval_seconds


class ActivationResult(BaseModel):
    activated: bool


def _activity_tracker(request: Request) -> ActivityTracker:
    return cast(ActivityTracker, request.app.state.activity_tracker)


@router.post("/heartbeat", status_code=204)
def heartbeat(
    request: Request,
    credentials: Annotated[SessionCredentials, Depends(require_mutation_security)],
) -> Response:
    _activity_tracker(request).touch(credentials.session_id)
    return Response(status_code=204)


@router.post("/shutdown", status_code=202)
def shutdown(
    request: Request,
    _: Annotated[SessionCredentials, Depends(require_mutation_security)],
) -> Response:
    _activity_tracker(request).request_shutdown()
    return Response(status_code=202)


@router.post("/activate", include_in_schema=False)
def activate(request: Request) -> ActivationResult:
    """Launcher-only hook: a second launch asks the running instance to focus its window.

    Guarded by the loopback Host check plus a per-run secret that only the
    owning launcher shares through its local runtime record, so browsers and
    other pages cannot trigger it.
    """
    security = cast(SecurityState, request.app.state.security)
    security.require_allowed_host(request.headers.get("host"))
    tracker = _activity_tracker(request)
    if not tracker.is_launcher_token(request.headers.get(LAUNCHER_TOKEN_HEADER)):
        raise AppError(
            code="PTS_AUTH_LAUNCHER_INVALID",
            message="启动器校验失败，请重新打开应用。",
            http_status=403,
            details={},
            retryable=False,
        )
    return ActivationResult(activated=tracker.request_activation())
