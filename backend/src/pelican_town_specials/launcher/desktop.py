"""Native desktop window shell (pywebview + Edge WebView2).

The launcher talks to the window through the injectable ``DesktopWindowRunner``
protocol so unit tests never open a real GUI window. ``webview`` is imported
lazily inside :class:`PyWebviewWindowRunner` so ``--no-browser`` and
``--exit-after-health-check`` runs never load the GUI stack.

Tech Pack T5A: the window is frameless with Windows 11 rounded corners, its
own taskbar icon and an in-app title bar driven through ``window.pywebview.api``.
It opens at once on a warm parchment splash while the local service boots in
the background, then switches to the app.
"""

from __future__ import annotations

import base64
import html
import io
import logging
import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from threading import Event, Lock, Thread
from typing import Any, Final, Protocol

WINDOW_TITLE = "鹈鹕镇新菜单 · Pelican Town Specials"
WINDOW_WIDTH = 1360
WINDOW_HEIGHT = 860
WINDOW_MIN_SIZE = (1024, 680)
WINDOW_BACKGROUND_COLOR = "#F6EEDB"
APP_USER_MODEL_ID: Final = "PelicanTownSpecials.Desktop"
ICON_FILE_NAME: Final = "pelican-town-specials.ico"
_REQUIRED_RENDERER: Final = "edgechromium"

_logger = logging.getLogger(__name__)


class DesktopWindowUnavailable(RuntimeError):
    """The native window could not be created (for example WebView2 is missing)."""


@dataclass(frozen=True, slots=True)
class DesktopWindowSpec:
    """What to show. Either a ready ``url`` or a ``prepare`` callable.

    ``prepare`` runs in the background behind the splash screen and returns the
    URL to load once the local service is healthy. Its errors close the window
    and are re-raised from :meth:`DesktopWindowRunner.run`.
    """

    url: str | None
    storage_path: Path
    prepare: Callable[[], str] | None = None
    title: str = WINDOW_TITLE
    width: int = WINDOW_WIDTH
    height: int = WINDOW_HEIGHT
    min_size: tuple[int, int] = WINDOW_MIN_SIZE
    background_color: str = WINDOW_BACKGROUND_COLOR
    icon_path: Path | None = field(default_factory=lambda: default_icon_path())


class DesktopWindowRunner(Protocol):
    def run(self, spec: DesktopWindowSpec) -> None:
        """Open the window on the calling (main) thread and block until it closes.

        Raises :class:`DesktopWindowUnavailable` when the window could not be shown.
        """

    def activate(self) -> bool:
        """Restore and focus an open window from any thread; False when none is open."""

    def close(self) -> None:
        """Close an open window from any thread without blocking; no-op when none."""


def default_icon_path() -> Path | None:
    """The app icon: bundled next to the executable, or in the repo when developing."""
    if getattr(sys, "frozen", False):
        candidate = Path(sys.executable).resolve().parent / "assets" / ICON_FILE_NAME
    else:
        candidate = Path(__file__).resolve().parents[4] / "packaging" / "assets" / ICON_FILE_NAME
    return candidate if candidate.is_file() else None


class DesktopShellApi:
    """Window controls exposed to the page as ``window.pywebview.api``.

    Only public methods are bridged; the window reference stays private so
    pywebview never walks into it.
    """

    def __init__(self) -> None:
        self._window: Any | None = None
        self._maximized = False

    def attach(self, window: Any) -> None:
        self._window = window
        window.events.maximized += self._on_maximized
        window.events.restored += self._on_restored

    def minimize(self) -> None:
        if self._window is not None:
            self._window.minimize()

    def toggle_maximize(self) -> bool:
        if self._window is None:
            return False
        if self._maximized:
            self._window.restore()
            self._maximized = False
        else:
            self._window.maximize()
            self._maximized = True
        return self._maximized

    def close(self) -> None:
        if self._window is not None:
            Thread(target=_destroy_quietly, args=(self._window,), daemon=True).start()

    def is_maximized(self) -> bool:
        return self._maximized

    def get_shell_info(self) -> dict[str, object]:
        return {"shell": "desktop", "frameless": True, "platform": sys.platform}

    def _on_maximized(self) -> None:
        self._maximized = True

    def _on_restored(self) -> None:
        self._maximized = False


class PyWebviewWindowRunner:
    """Runs a single pywebview window backed by the Edge WebView2 runtime."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._window: Any | None = None
        self._shown = Event()
        self._prepare_error: BaseException | None = None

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

        set_app_user_model_id()
        api = DesktopShellApi()
        self._prepare_error = None
        try:
            webview.settings["ALLOW_DOWNLOADS"] = True
            created = webview.create_window(
                spec.title,
                spec.url,
                html=None if spec.url is not None else splash_html(spec.icon_path),
                js_api=api,
                width=spec.width,
                height=spec.height,
                min_size=spec.min_size,
                resizable=True,
                frameless=True,
                easy_drag=False,
                background_color=spec.background_color,
                text_select=True,
            )
            if created is None:
                raise DesktopWindowUnavailable("pywebview did not create a window")
            window = created
            api.attach(window)
            window.events.initialized += on_initialized
            window.events.shown += self._shown.set
            window.events.shown += lambda: _decorate_native_window(window, spec)
            with self._lock:
                self._window = window
            spec.storage_path.mkdir(parents=True, exist_ok=True)
            start_kwargs: dict[str, Any] = {
                "gui": _REQUIRED_RENDERER,
                "private_mode": False,
                "storage_path": str(spec.storage_path),
            }
            if spec.icon_path is not None:
                start_kwargs["icon"] = str(spec.icon_path)
            if spec.prepare is not None:
                start_kwargs["func"] = self._load_when_ready
                start_kwargs["args"] = (window, spec.prepare)
            webview.start(**start_kwargs)
        except Exception as error:  # GUI backends raise many types
            if not self._shown.is_set():
                raise DesktopWindowUnavailable("desktop window failed to start") from error
            _logger.warning("Desktop window loop ended with an error", exc_info=True)
        finally:
            with self._lock:
                self._window = None
        if self._prepare_error is not None:
            raise self._prepare_error
        if not self._shown.is_set():
            raise DesktopWindowUnavailable(
                f"desktop window was not shown (renderer: {renderers or 'unknown'})"
            )

    def _load_when_ready(self, window: Any, prepare: Callable[[], str]) -> None:
        """Boot the service behind the splash, then switch the window to the app."""
        try:
            url = prepare()
        except BaseException as error:  # noqa: BLE001 - re-raised from run() on the main thread
            self._prepare_error = error
            _destroy_quietly(window)
            return
        try:
            window.load_url(url)
        except Exception:
            _logger.warning("Desktop window could not load the app", exc_info=True)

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


# --- Splash ---------------------------------------------------------------

def _icon_data_uri(icon_path: Path | None) -> str | None:
    if icon_path is None:
        return None
    try:
        from PIL import Image

        with Image.open(icon_path) as image:
            ico = getattr(image, "ico", None)
            source = ico.getimage(max(ico.sizes())) if ico is not None else image
            frame = source.convert("RGBA").resize((64, 64), Image.Resampling.NEAREST)
            buffer = io.BytesIO()
            frame.save(buffer, format="PNG")
    except Exception:  # noqa: BLE001 - the splash simply shows no icon
        return None
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def splash_html(icon_path: Path | None) -> str:
    """The warm parchment loading page shown while the local service boots.

    It mirrors the web app's ``AppLoadingScreen`` so the hand-over is seamless.
    """
    icon = _icon_data_uri(icon_path)
    icon_tag = (
        f'<img class="mark" src="{html.escape(icon)}" alt="" width="64" height="64">'
        if icon
        else '<div class="mark mark--fallback" aria-hidden="true"></div>'
    )
    return _SPLASH_TEMPLATE.replace("{icon}", icon_tag)


_SPLASH_TEMPLATE: Final = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>鹈鹕镇新菜单</title>
<style>
html,body{margin:0;height:100%;background:#F6EEDB;color:#3B2414;
font-family:"Microsoft YaHei","PingFang SC",sans-serif;-webkit-user-select:none;user-select:none}
body{display:grid;place-items:center}
.card{display:grid;justify-items:center;gap:14px;padding:36px 48px;background:#FFFDF7;
border:1px solid #E6D3AE;border-radius:16px;box-shadow:0 12px 32px rgba(110,72,34,.12)}
.mark{width:64px;height:64px;image-rendering:pixelated;border-radius:12px}
.mark--fallback{background:#AE7B4E}
.name{font-size:20px;font-weight:700;letter-spacing:.04em}
.sub{font-size:13px;color:#7A5A3C}
.bar{width:220px;height:8px;overflow:hidden;background:#EFE2C4;border-radius:999px}
.bar span{display:block;width:40%;height:100%;background:#56883B;border-radius:999px;
animation:slide 1.2s ease-in-out infinite}
@keyframes slide{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}
.drag{position:fixed;inset:0 0 auto 0;height:40px}
</style></head>
<body><div class="drag pywebview-drag-region"></div>
<main class="card" role="status" aria-live="polite">{icon}
<div class="name">鹈鹕镇新菜单</div>
<div class="sub">正在打开厨房… Opening the kitchen…</div>
<div class="bar"><span></span></div></main></body></html>"""


# --- Win32 window chrome ---------------------------------------------------

_DWMWA_WINDOW_CORNER_PREFERENCE: Final = 33
_DWMWCP_ROUND: Final = 2
_GWL_STYLE: Final = -16
_WS_MINIMIZEBOX: Final = 0x00020000
_WS_MAXIMIZEBOX: Final = 0x00010000
_WS_THICKFRAME: Final = 0x00040000
_SWP_FRAME_ONLY: Final = 0x0001 | 0x0002 | 0x0004 | 0x0020  # NOSIZE|NOMOVE|NOZORDER|FRAMECHANGED
_WM_SETICON: Final = 0x0080
_ICON_SMALL: Final = 0
_ICON_BIG: Final = 1
_IMAGE_ICON: Final = 1
_LR_LOADFROMFILE: Final = 0x0010
_GWLP_WNDPROC: Final = -4
_WM_SIZE: Final = 0x0005
_WM_NCCALCSIZE: Final = 0x0083
_WM_NCHITTEST: Final = 0x0084
_SIZE_MAXIMIZED: Final = 2
_SM_CXSIZEFRAME: Final = 32
_SM_CYSIZEFRAME: Final = 33
_SM_CXPADDEDBORDER: Final = 92
_RESIZE_EDGE: Final = 5  # px at 96 DPI: the thin parchment strip that resizes the window
_HT_EDGES: Final = {
    (True, False, False, False): 10,  # HTLEFT
    (False, True, False, False): 11,  # HTRIGHT
    (False, False, True, False): 12,  # HTTOP
    (False, False, False, True): 15,  # HTBOTTOM
    (True, False, True, False): 13,  # HTTOPLEFT
    (False, True, True, False): 14,  # HTTOPRIGHT
    (True, False, False, True): 16,  # HTBOTTOMLEFT
    (False, True, False, True): 17,  # HTBOTTOMRIGHT
}


def set_app_user_model_id() -> None:
    """Group the window under its own taskbar entry and icon (not python.exe)."""
    if sys.platform != "win32":
        return
    try:
        import ctypes

        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP_USER_MODEL_ID)
    except Exception:
        _logger.warning("AppUserModelID could not be set", exc_info=True)


def _native_hwnd(window: Any, title: str) -> int | None:
    native = getattr(window, "native", None)
    handle = getattr(native, "Handle", None)
    if handle is not None:
        try:
            return int(handle.ToInt64())
        except Exception:
            _logger.debug("Native handle unavailable", exc_info=True)
    try:
        import ctypes

        found = ctypes.windll.user32.FindWindowW(None, title)
    except Exception:  # noqa: BLE001 - no window chrome without a handle
        return None
    return int(found) or None


def _decorate_native_window(window: Any, spec: DesktopWindowSpec) -> None:
    """Rounded Win11 corners, the app icon and native resize/minimize/snap."""
    if sys.platform != "win32":
        return
    hwnd = _native_hwnd(window, spec.title)
    if hwnd is None:
        return
    try:
        apply_window_chrome(hwnd, spec.icon_path, getattr(window, "native", None))
    except Exception:  # the window still works with the stock frame
        _logger.warning("Window chrome could not be applied", exc_info=True)


def apply_window_chrome(hwnd: int, icon_path: Path | None, native: Any = None) -> None:
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.windll.user32
    handle = wintypes.HWND(hwnd)
    try:
        preference = ctypes.c_int(_DWMWCP_ROUND)
        ctypes.windll.dwmapi.DwmSetWindowAttribute(
            handle,
            _DWMWA_WINDOW_CORNER_PREFERENCE,
            ctypes.byref(preference),
            ctypes.sizeof(preference),
        )
    except Exception:  # Windows 10 has no corner preference; square corners stay
        _logger.debug("Rounded corners unavailable", exc_info=True)
    try:
        # The thick frame keeps native resize, Win11 snap layouts and the
        # minimize/maximize animations; the subclass below hides the white
        # system frame it would otherwise paint around a borderless window.
        _SUBCLASSES.append(_FramelessFrame(hwnd, native))
        user32.GetWindowLongW.restype = ctypes.c_long
        style = user32.GetWindowLongW(handle, _GWL_STYLE)
        wanted = style | _WS_MINIMIZEBOX | _WS_MAXIMIZEBOX | _WS_THICKFRAME
        if wanted != style:
            user32.SetWindowLongW(handle, _GWL_STYLE, wanted)
        user32.SetWindowPos(handle, None, 0, 0, 0, 0, _SWP_FRAME_ONLY)
    except Exception:
        _logger.warning("Window style bits could not be set", exc_info=True)
    if icon_path is None:
        return
    try:
        user32.LoadImageW.restype = wintypes.HANDLE
        for which, size in ((_ICON_SMALL, 16), (_ICON_BIG, 32)):
            icon = user32.LoadImageW(
                None, str(icon_path), _IMAGE_ICON, size, size, _LR_LOADFROMFILE
            )
            if icon:
                user32.SendMessageW(handle, _WM_SETICON, which, icon)
    except Exception:
        _logger.warning("Window icon could not be set", exc_info=True)


class _FramelessFrame:
    """Window-procedure subclass for the frameless desktop window (Windows).

    * ``WM_NCCALCSIZE`` returns no non-client area, so ``WS_THICKFRAME`` adds
      native resizing and snapping without a visible system frame; maximized,
      the client is inset by the frame thickness so nothing is clipped.
    * ``WM_NCHITTEST`` turns a thin edge strip into resize handles. The
      WebView fills the form, so the form keeps a few pixels of parchment
      padding there (dropped while maximized) for the cursor to reach.
    """

    def __init__(self, hwnd: int, native: Any) -> None:
        import ctypes
        from ctypes import wintypes

        self._ctypes = ctypes
        self._user32 = ctypes.windll.user32
        self._hwnd = hwnd
        self._native = native
        lresult = ctypes.c_ssize_t
        proc_type = ctypes.WINFUNCTYPE(
            lresult, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM
        )
        self._user32.CallWindowProcW.argtypes = [
            ctypes.c_void_p, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM
        ]
        self._user32.CallWindowProcW.restype = lresult
        self._user32.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_void_p]
        self._user32.SetWindowLongPtrW.restype = ctypes.c_void_p
        self._callback = proc_type(self._window_proc)
        self._edge = self._scaled(_RESIZE_EDGE)
        self._previous = self._user32.SetWindowLongPtrW(
            hwnd, _GWLP_WNDPROC, ctypes.cast(self._callback, ctypes.c_void_p)
        )
        self._set_padding(maximized=bool(self._user32.IsZoomed(hwnd)))

    def _scaled(self, value: int) -> int:
        try:
            dpi = int(self._user32.GetDpiForWindow(self._hwnd)) or 96
        except Exception:  # noqa: BLE001 - pre-Win10 systems: assume 96 DPI
            dpi = 96
        return max(1, round(value * dpi / 96))

    def _set_padding(self, *, maximized: bool) -> None:
        native = self._native
        if native is None:
            return
        size = 0 if maximized else self._edge
        try:
            # pythonnet's .NET namespaces (only present inside the WinForms shell).
            from System import Action  # type: ignore[import-not-found]
            from System.Windows.Forms import Padding  # type: ignore[import-not-found]

            def apply() -> None:
                native.Padding = Padding(size)

            if native.InvokeRequired:
                native.BeginInvoke(Action(apply))
            else:
                apply()
        except Exception:
            _logger.debug("Window edge padding could not be set", exc_info=True)

    def _window_proc(self, hwnd: int, msg: int, wparam: int, lparam: int) -> int:
        try:
            if msg == _WM_NCCALCSIZE and wparam:
                if self._user32.IsZoomed(hwnd):
                    self._inset_maximized(lparam)
                return 0
            if msg == _WM_NCHITTEST and not self._user32.IsZoomed(hwnd):
                hit = self._hit_test(hwnd, lparam)
                if hit is not None:
                    return hit
            if msg == _WM_SIZE:
                self._set_padding(maximized=wparam == _SIZE_MAXIMIZED)
        except Exception:
            _logger.debug("Frameless window message failed", exc_info=True)
        return int(self._user32.CallWindowProcW(self._previous, hwnd, msg, wparam, lparam))

    def _inset_maximized(self, lparam: int) -> None:
        from ctypes import wintypes

        rect = wintypes.RECT.from_address(lparam)
        padded = self._user32.GetSystemMetrics(_SM_CXPADDEDBORDER)
        dx = self._user32.GetSystemMetrics(_SM_CXSIZEFRAME) + padded
        dy = self._user32.GetSystemMetrics(_SM_CYSIZEFRAME) + padded
        rect.left += dx
        rect.right -= dx
        rect.top += dy
        rect.bottom -= dy

    def _hit_test(self, hwnd: int, lparam: int) -> int | None:
        from ctypes import wintypes

        x = self._ctypes.c_short(lparam & 0xFFFF).value
        y = self._ctypes.c_short((lparam >> 16) & 0xFFFF).value
        rect = wintypes.RECT()
        self._user32.GetWindowRect(hwnd, self._ctypes.byref(rect))
        edge = self._edge
        key = (
            x < rect.left + edge,
            x >= rect.right - edge,
            y < rect.top + edge,
            y >= rect.bottom - edge,
        )
        return _HT_EDGES.get(key)


# Subclassed windows must keep their callbacks alive for the window's lifetime.
_SUBCLASSES: list[_FramelessFrame] = []

