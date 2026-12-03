"""Headless tests for the pywebview runner: a fake ``webview`` module stands in for the GUI."""

from __future__ import annotations

import sys
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from types import ModuleType
from typing import Any, Self

import pytest

from pelican_town_specials.launcher.desktop import (
    DesktopWindowSpec,
    DesktopWindowUnavailable,
    PyWebviewWindowRunner,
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


class _FakeWindow:
    def __init__(self, title: str, url: str, kwargs: dict[str, Any]) -> None:
        self.title = title
        self.url = url
        self.kwargs = kwargs
        self.events = _FakeEvents()
        self.calls: list[str] = []
        self.on_top_values: list[bool] = []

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

    def create_window(self, title: str, url: str, **kwargs: Any) -> _FakeWindow:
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
        if self.during_loop is not None:
            self.during_loop(window)


@pytest.fixture
def install_webview(monkeypatch: pytest.MonkeyPatch) -> Iterator[Callable[[_FakeWebview], None]]:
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
    assert window.kwargs["background_color"] == "#F6EEDB"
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
