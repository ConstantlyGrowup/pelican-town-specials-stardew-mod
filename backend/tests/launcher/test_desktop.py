"""Headless tests for the pywebview runner: a fake ``webview`` module stands in for the GUI."""

from __future__ import annotations

import sys
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from types import ModuleType
from typing import Any, Self

import pytest

from pelican_town_specials.launcher import desktop
from pelican_town_specials.launcher.desktop import (
    DesktopShellApi,
    DesktopWindowSpec,
    DesktopWindowUnavailable,
    PyWebviewWindowRunner,
    default_icon_path,
    splash_html,
)


class _FakeEvent:
    def __init__(self) -> None:
        self.handlers: list[Callable[..., Any]] = []

    def __iadd__(self, handler: Callable[..., Any]) -> Self:
        self.handlers.append(handler)
        return self


class _FakeEvents:
    def __init__(self) -> None:
        self.initialized = _FakeEvent()
        self.shown = _FakeEvent()
        self.maximized = _FakeEvent()
        self.restored = _FakeEvent()


class _FakeHandle:
    def ToInt64(self) -> int:
        return 4242


class _FakeNative:
    Handle = _FakeHandle()


class _FakeWindow:
    def __init__(self, title: str, url: str | None, kwargs: dict[str, Any]) -> None:
        self.title = title
        self.url = url
        self.kwargs = kwargs
        self.events = _FakeEvents()
        self.calls: list[str] = []
        self.on_top_values: list[bool] = []
        self.loaded: list[str] = []
        self.native = _FakeNative()

    def load_url(self, url: str) -> None:
        self.loaded.append(url)

    def minimize(self) -> None:
        self.calls.append("minimize")

    def maximize(self) -> None:
        self.calls.append("maximize")

    def restore(self) -> None:
        self.calls.append("restore")

    def show(self) -> None:
        self.calls.append("show")

    def destroy(self) -> None:
        self.calls.append("destroy")

    @property
    def on_top(self) -> bool:
        return self.on_top_values[-1] if self.on_top_values else False

    @on_top.setter
    def on_top(self, value: bool) -> None:
        self.on_top_values.append(value)


class _FakeWebview(ModuleType):
    def __init__(
        self,
        *,
        renderer: str = "edgechromium",
        start_error: Exception | None = None,
        during_loop: Callable[[_FakeWindow], None] | None = None,
    ) -> None:
        super().__init__("webview")
        self.settings: dict[str, Any] = {"ALLOW_DOWNLOADS": False}
        self.renderer = renderer
        self.start_error = start_error
        self.during_loop = during_loop
        self.windows: list[_FakeWindow] = []
        self.start_kwargs: dict[str, Any] = {}

    def create_window(self, title: str, url: str | None, **kwargs: Any) -> _FakeWindow:
        window = _FakeWindow(title, url, kwargs)
        self.windows.append(window)
        return window

    def start(self, **kwargs: Any) -> None:
        self.start_kwargs = kwargs
        if self.start_error is not None:
            raise self.start_error
        window = self.windows[-1]
        results = [handler(self.renderer) for handler in window.events.initialized.handlers]
        if any(result is False for result in results):
            return
        for handler in window.events.shown.handlers:
            handler()
        func = kwargs.get("func")
        if func is not None:
            func(*kwargs.get("args", ()))
        if self.during_loop is not None:
            self.during_loop(window)


@pytest.fixture
def chrome_calls(monkeypatch: pytest.MonkeyPatch) -> list[tuple[int, Path | None]]:
    """Records the Win32 chrome step instead of touching real windows."""
    calls: list[tuple[int, Path | None]] = []
    monkeypatch.setattr(
        desktop, "apply_window_chrome", lambda hwnd, icon, native=None: calls.append((hwnd, icon))
    )
    monkeypatch.setattr(desktop, "set_app_user_model_id", lambda: calls.append((0, None)))
    return calls


@pytest.fixture
def install_webview(
    monkeypatch: pytest.MonkeyPatch, chrome_calls: list[tuple[int, Path | None]]
) -> Iterator[Callable[[_FakeWebview], None]]:
    def install(fake: _FakeWebview) -> None:
        monkeypatch.setitem(sys.modules, "webview", fake)

    yield install


def _spec(tmp_path: Path) -> DesktopWindowSpec:
    return DesktopWindowSpec(
        url="http://127.0.0.1:43127/#launch=token",
        storage_path=tmp_path / "app-state" / "webview",
    )


def test_runner_opens_edge_window_with_product_spec(
    tmp_path: Path, install_webview: Callable[[_FakeWebview], None]
) -> None:
    fake = _FakeWebview()
    install_webview(fake)

    PyWebviewWindowRunner().run(_spec(tmp_path))

    [window] = fake.windows
    assert window.title == "鹈鹕镇新菜单 · Pelican Town Specials"
    assert window.url == "http://127.0.0.1:43127/#launch=token"
    assert window.kwargs["width"] == 1360
    assert window.kwargs["height"] == 860
    assert window.kwargs["min_size"] == (1024, 680)
    assert window.kwargs["background_color"] == "#F2E2C9"
    # T5A: frameless, resizable, the in-app title bar drags (no easy-drag).
    assert window.kwargs["frameless"] is True
    assert window.kwargs["easy_drag"] is False
    assert window.kwargs["resizable"] is True
    assert isinstance(window.kwargs["js_api"], DesktopShellApi)
    assert window.kwargs["html"] is None
    assert fake.settings["ALLOW_DOWNLOADS"] is True
    assert fake.start_kwargs["gui"] == "edgechromium"
    assert fake.start_kwargs["private_mode"] is False
    assert fake.start_kwargs["storage_path"] == str(tmp_path / "app-state" / "webview")
    assert (tmp_path / "app-state" / "webview").is_dir()


def test_runner_rejects_legacy_mshtml_fallback(
    tmp_path: Path, install_webview: Callable[[_FakeWebview], None]
) -> None:
    install_webview(_FakeWebview(renderer="mshtml"))

    with pytest.raises(DesktopWindowUnavailable):
        PyWebviewWindowRunner().run(_spec(tmp_path))


def test_runner_reports_start_failure_as_unavailable(
    tmp_path: Path, install_webview: Callable[[_FakeWebview], None]
) -> None:
    install_webview(_FakeWebview(start_error=RuntimeError("WebView2Loader.dll missing")))

    with pytest.raises(DesktopWindowUnavailable):
        PyWebviewWindowRunner().run(_spec(tmp_path))


def test_runner_reports_missing_pywebview_as_unavailable(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(sys.modules, "webview", None)

    with pytest.raises(DesktopWindowUnavailable):
        PyWebviewWindowRunner().run(_spec(tmp_path))


def test_runner_activate_and_close_while_window_is_open(
    tmp_path: Path, install_webview: Callable[[_FakeWebview], None]
) -> None:
    runner = PyWebviewWindowRunner()
    observed: dict[str, object] = {}

    def during_loop(window: _FakeWindow) -> None:
        observed["activated"] = runner.activate()
        runner.close()
        deadline = time.monotonic() + 2
        while "destroy" not in window.calls and time.monotonic() < deadline:
            time.sleep(0.01)
        observed["calls"] = list(window.calls)
        observed["on_top"] = list(window.on_top_values)

    install_webview(_FakeWebview(during_loop=during_loop))

    runner.run(_spec(tmp_path))

    assert observed == {
        "activated": True,
        "calls": ["restore", "show", "destroy"],
        "on_top": [True, False],
    }
    # After the loop ends the runner holds no window.
    assert runner.activate() is False
    runner.close()


def test_runner_without_window_does_nothing() -> None:
    runner = PyWebviewWindowRunner()

    assert runner.activate() is False
    runner.close()


def test_runner_shows_the_splash_then_loads_the_prepared_app(
    tmp_path: Path,
    install_webview: Callable[[_FakeWebview], None],
    chrome_calls: list[tuple[int, Path | None]],
) -> None:
    fake = _FakeWebview()
    install_webview(fake)
    icon = default_icon_path()
    spec = DesktopWindowSpec(
        url=None,
        prepare=lambda: "http://127.0.0.1:43127/#launch=fresh",
        storage_path=tmp_path / "webview",
    )

    PyWebviewWindowRunner().run(spec)

    [window] = fake.windows
    assert window.url is None
    assert "鹈鹕镇新菜单" in window.kwargs["html"]
    assert "pywebview-drag-region" in window.kwargs["html"]
    assert window.loaded == ["http://127.0.0.1:43127/#launch=fresh"]
    # The taskbar identity is set before the window, the chrome once it shows.
    assert chrome_calls == [(0, None), (4242, icon)]
    if icon is not None:
        assert fake.start_kwargs["icon"] == str(icon)


def test_a_failed_boot_closes_the_splash_and_reraises(
    tmp_path: Path, install_webview: Callable[[_FakeWebview], None]
) -> None:
    fake = _FakeWebview()
    install_webview(fake)

    def boot() -> str:
        raise TimeoutError("health check timed out")

    with pytest.raises(TimeoutError):
        PyWebviewWindowRunner().run(
            DesktopWindowSpec(url=None, prepare=boot, storage_path=tmp_path / "webview")
        )
    assert fake.windows[0].calls == ["destroy"]
    assert fake.windows[0].loaded == []


def test_shell_api_drives_the_window(tmp_path: Path) -> None:
    window = _FakeWindow("t", None, {})
    api = DesktopShellApi()
    api.attach(window)

    api.minimize()
    assert api.toggle_maximize() is True
    assert api.is_maximized() is True
    assert api.toggle_maximize() is False
    for handler in window.events.maximized.handlers:
        handler()
    assert api.is_maximized() is True
    for handler in window.events.restored.handlers:
        handler()
    assert api.is_maximized() is False
    assert api.get_shell_info()["frameless"] is True
    assert window.calls == ["minimize", "maximize", "restore"]


def test_splash_embeds_the_app_icon_inline() -> None:
    icon = default_icon_path()
    assert icon is not None, "the repo ships packaging/assets/pelican-town-specials.ico"
    page = splash_html(icon)
    assert 'src="data:image/png;base64,' in page
    assert "http" not in page.replace("http-equiv", "")  # fully offline
    assert "mark--fallback" in splash_html(None)



def test_frameless_frame_turns_the_edge_strip_into_resize_handles() -> None:
    import ctypes
    from ctypes import wintypes

    class _FakeUser32:
        def GetWindowRect(self, _hwnd: int, rect_ref: Any) -> int:
            rect = ctypes.cast(rect_ref, ctypes.POINTER(wintypes.RECT)).contents
            rect.left, rect.top, rect.right, rect.bottom = 100, 100, 900, 700
            return 1

    frame = object.__new__(desktop._FramelessFrame)
    frame._ctypes = ctypes  # type: ignore[attr-defined]
    frame._user32 = _FakeUser32()  # type: ignore[attr-defined]
    frame._edge = 5  # type: ignore[attr-defined]

    def hit(x: int, y: int) -> int | None:
        return frame._hit_test(1, ((y & 0xFFFF) << 16) | (x & 0xFFFF))

    assert hit(101, 400) == 10  # HTLEFT
    assert hit(898, 400) == 11  # HTRIGHT
    assert hit(500, 101) == 12  # HTTOP
    assert hit(500, 698) == 15  # HTBOTTOM
    assert hit(101, 101) == 13  # HTTOPLEFT
    assert hit(898, 698) == 17  # HTBOTTOMRIGHT
    assert hit(500, 400) is None  # inside: the page handles it
    # x = -50 (a monitor left of the primary) decodes as negative, i.e. left of
    # the window, never as 65486 (which would read as the right edge).
    assert frame._hit_test(1, ((400 & 0xFFFF) << 16) | (-50 & 0xFFFF)) == 10


# --- Tech Pack T6A: tavern palette, zero white rim, native edge resizing ---


def test_window_background_and_splash_use_the_tavern_palette() -> None:
    assert desktop.WINDOW_BACKGROUND_COLOR == "#F2E2C9"
    assert DesktopWindowSpec(url=None, storage_path=Path(".")).background_color == "#F2E2C9"
    page = splash_html(None)
    for colour in ("#F2E2C9", "#341A10", "#754E35", "#FBF1DF", "#E8D4B4", "#4D8538", "#3D1C13"):
        assert colour in page, colour
    assert "rgba(103,45,27,.16)" in page
    assert "0 14px 36px rgba(53,24,16,.14)" in page
    # The T5A pale parchment is gone.
    for stale in ("#F6EEDB", "#FFFDF7", "#AE7B4E", "#56883B"):
        assert stale not in page, stale


def test_start_resize_maps_the_eight_edges_to_win32_hit_codes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[tuple[Any, int]] = []

    def fake_begin(window: Any, code: int) -> bool:
        sent.append((window, code))
        return True

    monkeypatch.setattr(desktop, "begin_native_resize", fake_begin)
    window = _FakeWindow("t", None, {})
    api = DesktopShellApi()
    api.attach(window)

    expected = {
        "left": 10,
        "right": 11,
        "top": 12,
        "top-left": 13,
        "top-right": 14,
        "bottom": 15,
        "bottom-left": 16,
        "bottom-right": 17,
    }
    assert desktop.RESIZE_EDGE_HIT_CODES == expected
    for edge, code in expected.items():
        assert api.start_resize(edge) is True
        assert sent[-1] == (window, code)
    assert len(sent) == 8


def test_start_resize_refuses_bad_edges_no_window_and_maximized(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[int] = []
    monkeypatch.setattr(desktop, "begin_native_resize", lambda _w, code: sent.append(code) or True)

    assert DesktopShellApi().start_resize("left") is False  # no window yet

    window = _FakeWindow("t", None, {})
    api = DesktopShellApi()
    api.attach(window)
    for bad in ("", "middle", "LEFT", "caption", None, 10):
        assert api.start_resize(bad) is False  # type: ignore[arg-type]
    for handler in window.events.maximized.handlers:
        handler()
    assert api.start_resize("right") is False
    for handler in window.events.restored.handlers:
        handler()
    assert api.start_resize("right") is True
    assert sent == [11]


def test_begin_native_resize_needs_a_native_window() -> None:
    class _NoNative:
        native = None

    assert desktop.begin_native_resize(_NoNative(), 10) is False


class _FakeForm:
    def __init__(self, *, invoke_required: bool) -> None:
        self.InvokeRequired = invoke_required
        self.Padding: Any = "untouched"
        self.BackColor: Any = "untouched"
        self.invoked: list[Callable[[], None]] = []

    def BeginInvoke(self, action: Callable[[], None]) -> None:
        self.invoked.append(action)


def _fake_dotnet(monkeypatch: pytest.MonkeyPatch) -> None:
    class _Color:
        @staticmethod
        def FromArgb(*rgb: int) -> tuple[str, tuple[int, ...]]:
            return ("color", rgb)

    monkeypatch.setattr(
        desktop,
        "_dotnet_form_types",
        lambda: (lambda fn: fn, lambda size: ("padding", size), _Color),
    )


@pytest.mark.parametrize("invoke_required", [False, True])
def test_the_form_is_filled_edge_to_edge_without_padding(
    monkeypatch: pytest.MonkeyPatch, invoke_required: bool
) -> None:
    _fake_dotnet(monkeypatch)
    form = _FakeForm(invoke_required=invoke_required)

    desktop._fill_native_form(form)
    for action in form.invoked:  # the UI thread runs the marshalled call
        action()

    assert form.Padding == ("padding", 0)
    assert form.BackColor == ("color", (0xF2, 0xE2, 0xC9))
    desktop._fill_native_form(None)  # no form: nothing to do


def test_frameless_frame_never_pads_the_form_on_resize(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_dotnet(monkeypatch)

    class _FakeUser32:
        def __init__(self) -> None:
            self.zoomed = False

        def IsZoomed(self, _hwnd: int) -> bool:
            return self.zoomed

        def CallWindowProcW(self, *_args: Any) -> int:
            return 0

    assert not hasattr(desktop._FramelessFrame, "_set_padding")
    form = _FakeForm(invoke_required=False)
    frame = object.__new__(desktop._FramelessFrame)
    frame._native = form  # type: ignore[attr-defined]
    frame._user32 = _FakeUser32()  # type: ignore[attr-defined]
    frame._previous = 0  # type: ignore[attr-defined]

    wm_size, size_restored, size_maximized = 0x0005, 0, 2
    for state in (size_restored, size_maximized, size_restored):
        frame._window_proc(1, wm_size, state, 0)
    assert form.Padding == "untouched"
    assert form.invoked == []


def test_pick_stardew_directory_is_native_and_handles_cancel(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from types import SimpleNamespace

    monkeypatch.setitem(sys.modules, "webview", SimpleNamespace(FileDialog=SimpleNamespace(FOLDER=20)))
    api = DesktopShellApi()
    assert api.pick_stardew_directory() is None
    choices = iter([(str(tmp_path),), None])

    def pick(mode: int):
        assert mode == 20
        return next(choices)

    api.attach(SimpleNamespace(events=_FakeEvents(), create_file_dialog=pick))
    assert api.pick_stardew_directory() == str(tmp_path)
    assert api.pick_stardew_directory() is None
