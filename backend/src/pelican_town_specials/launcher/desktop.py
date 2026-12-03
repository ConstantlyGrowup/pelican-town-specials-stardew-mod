"""Native desktop window shell (pywebview + Edge WebView2).

The launcher talks to the window through the injectable ``DesktopWindowRunner``
protocol so unit tests never open a real GUI window. ``webview`` is imported
lazily inside :class:`PyWebviewWindowRunner` so ``--no-browser`` and
``--exit-after-health-check`` runs never load the GUI stack.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from threading import Event, Lock, Thread
from typing import Any, Final, Protocol

WINDOW_TITLE = "鹈鹕镇新菜单 · Pelican Town Specials"
WINDOW_WIDTH = 1360
WINDOW_HEIGHT = 860
WINDOW_MIN_SIZE = (1024, 680)
WINDOW_BACKGROUND_COLOR = "#F6EEDB"
_REQUIRED_RENDERER: Final = "edgechromium"

_logger = logging.getLogger(__name__)


class DesktopWindowUnavailable(RuntimeError):
    """The native window could not be created (for example WebView2 is missing)."""


@dataclass(frozen=True, slots=True)
class DesktopWindowSpec:
    url: str
    storage_path: Path
    title: str = WINDOW_TITLE
    width: int = WINDOW_WIDTH
    height: int = WINDOW_HEIGHT
    min_size: tuple[int, int] = WINDOW_MIN_SIZE
    background_color: str = WINDOW_BACKGROUND_COLOR


class DesktopWindowRunner(Protocol):
    def run(self, spec: DesktopWindowSpec) -> None:
        """Open the window on the calling (main) thread and block until it closes.

        Raises :class:`DesktopWindowUnavailable` when the window could not be shown.
        """

    def activate(self) -> bool:
        """Restore and focus an open window from any thread; False when none is open."""

    def close(self) -> None:
        """Close an open window from any thread without blocking; no-op when none."""


class PyWebviewWindowRunner:
    """Runs a single pywebview window backed by the Edge WebView2 runtime."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._window: Any | None = None
        self._shown = Event()

    def run(self, spec: DesktopWindowSpec) -> None:
        try:
            import webview
        except Exception as error:  # pythonnet/clr loader failures vary
            raise DesktopWindowUnavailable("pywebview could not be loaded") from error

        renderers: list[str] = []

        def on_initialized(renderer: str) -> bool:
            renderers.append(renderer)
            # pywebview silently falls back to legacy MSHTML when WebView2 is
            # missing; abort so the launcher can fall back to the system browser.
            return renderer == _REQUIRED_RENDERER

        try:
            webview.settings["ALLOW_DOWNLOADS"] = True
            created = webview.create_window(
                spec.title,
                spec.url,
                width=spec.width,
                height=spec.height,
                min_size=spec.min_size,
                background_color=spec.background_color,
                text_select=True,
            )
            if created is None:
                raise DesktopWindowUnavailable("pywebview did not create a window")
            window = created
            window.events.initialized += on_initialized
            window.events.shown += self._shown.set
            with self._lock:
                self._window = window
            spec.storage_path.mkdir(parents=True, exist_ok=True)
            webview.start(
                gui=_REQUIRED_RENDERER,
                private_mode=False,
                storage_path=str(spec.storage_path),
            )
        except Exception as error:  # GUI backends raise many types
            if not self._shown.is_set():
                raise DesktopWindowUnavailable("desktop window failed to start") from error
            _logger.warning("Desktop window loop ended with an error", exc_info=True)
        finally:
            with self._lock:
                self._window = None
        if not self._shown.is_set():
            raise DesktopWindowUnavailable(
                f"desktop window was not shown (renderer: {renderers or 'unknown'})"
            )

    def activate(self) -> bool:
        window = self._shown_window()
        if window is None:
            return False
        try:
            window.restore()
            window.show()
            # Toggling TopMost reliably raises the window above other apps on Windows.
            window.on_top = True
            window.on_top = False
        except Exception:
            _logger.warning("Desktop window could not be activated", exc_info=True)
            return False
        return True

    def close(self) -> None:
        window = self._shown_window()
        if window is None:
            return
        # destroy() marshals onto the GUI thread; never block the caller (the
        # server event loop or a request worker) while the window closes.
        Thread(target=_destroy_quietly, args=(window,), daemon=True).start()

    def _shown_window(self) -> Any | None:
        with self._lock:
            window = self._window
        if window is None or not self._shown.is_set():
            return None
        return window


def _destroy_quietly(window: Any) -> None:
    try:
        window.destroy()
    except Exception:
        _logger.warning("Desktop window could not be closed", exc_info=True)
