"""Offline installation from real compiler output into isolated game directories."""

from __future__ import annotations

import io
import json
import os
import shutil
import stat
import struct
from pathlib import Path
from uuid import UUID, uuid4
from zipfile import ZipFile, ZipInfo

import pytest

from pelican_town_specials.domain.export import ExportStatus

from .conftest import ApiClient, ApiServices
from .test_exports import _export_body, _seed_archived_dish

BASE = "/api/v1/stardew"
ENV = "PTS_STARDEW_MODS_DIR"


@pytest.fixture(autouse=True)
def isolated(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv(ENV, raising=False)
    monkeypatch.setattr("pelican_town_specials.application.stardew_paths.WINDOWS", False)


def game(root: Path) -> Path:
    root.mkdir(parents=True)
    (root / "Stardew Valley.exe").touch()
    return root


def choose(api: ApiClient, path: Path | str):
    return api.client.put(f"{BASE}/install-path", headers=api.mutation_headers, json={"path": str(path)})


def upload(api: ApiClient, name: str, payload: bytes):
    return api.client.post(f"{BASE}/resolve-shortcut", headers=api.mutation_headers, files={"file": (name, payload)})


def inspect(api: ApiClient) -> dict:
    response = api.client.get(f"{BASE}/environment", headers=api.session_headers)
    assert response.status_code == 200
    return response.json()


def test_inspect_and_recover_saved_selection(
    services: ApiServices, auth_client: ApiClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert inspect(auth_client) == {
        "detected": False, "source": "NONE", "gameDir": None, "modsDir": None,
        "gameExeFound": False, "smapiInstalled": False,
        "contentPatcherInstalled": False, "contentPatcherVersion": None,
        "contentPatcherOutdated": False,
    }
    fallback = tmp_path / "other" / "Mods"
    fallback.mkdir(parents=True)
    (fallback.parent / "Stardew Valley.dll").touch()
    monkeypatch.setenv(ENV, str(fallback))
    assert inspect(auth_client)["source"] == "ENV"
    assert inspect(auth_client)["gameExeFound"]
    root = game(tmp_path / "星露谷")
    first = choose(auth_client, root / "Stardew Valley.exe").json()
    assert first["detected"] and first["gameExeFound"] and not first["smapiInstalled"]
    mods = root / "Mods"
    assert first["modsDir"] == str(mods) and not mods.exists()
    (root / "StardewModdingAPI.exe").touch()
    folder = mods / "Frameworks" / "Patcher"
    folder.mkdir(parents=True)
    (folder / "manifest.json").write_text(
        '{ /* mod */ "UniqueID":"pathoschild.contentpatcher", // comment\n'
        ' "Info":"https://example.org/a/*b*/", "Version":"2.9.0"}', encoding="utf-8-sig",
    )
    (mods / "bad").mkdir()
    (mods / "bad" / "manifest.json").write_text("{broken")
    selected = choose(auth_client, mods).json()
    assert selected == {
        "gameDir": str(root), "modsDir": str(mods), "detected": True, "source": "SAVED",
        "gameExeFound": True, "smapiInstalled": True, "contentPatcherInstalled": True,
        "contentPatcherVersion": "2.9.0", "contentPatcherOutdated": False,
    }
    state = services.workspace.app_state_dir / "stardew-install.json"
    assert json.loads(state.read_bytes()) == {"gameDir": str(root), "modsDir": str(mods)}
    state.write_bytes(b"broken")
    assert inspect(auth_client) == selected
    (folder / "deeper").mkdir()
    (folder / "manifest.json").rename(folder / "deeper" / "manifest.json")
    assert not inspect(auth_client)["contentPatcherInstalled"]
    root.rename(tmp_path / "moved")
    assert inspect(auth_client)["source"] == "ENV"


def test_a_removed_selection_does_not_reactivate_an_older_game(
    auth_client: ApiClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # .bak protects against corrupt state, not changes to which drive is mounted.
    previous = game(tmp_path / "previous")
    current = game(tmp_path / "current")
    fallback = tmp_path / "fallback" / "Mods"
    fallback.mkdir(parents=True)
    monkeypatch.setenv(ENV, str(fallback))
    assert choose(auth_client, previous).status_code == 200
    assert choose(auth_client, current).status_code == 200
    current.rename(tmp_path / "moved")
    assert inspect(auth_client)["modsDir"] == str(fallback)


def test_steam_libraries_registry_order_and_url(
    auth_client: ApiClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from pelican_town_specials.application import stardew_paths as paths

    steam = tmp_path / "steam"
    library = tmp_path / "another volume"
    (steam / "steamapps").mkdir(parents=True)
    target = game(library / "steamapps" / "common" / "Stardew Valley")
    vdf = steam / "steamapps" / "libraryfolders.vdf"
    vdf.write_text(
        '"libraryfolders" { "0" { "path" "C:\\\\Steam" "apps" { "413150" "729184130" } } '
        '"1" { "path" "F:\\\\SteamLibrary" } }'
    )
    assert list(paths.steam_libraries(steam))[1:] == [Path(r"C:\Steam"), Path(r"F:\SteamLibrary")]
    vdf.write_text('"libraryfolders" { "1" { "path" ' + json.dumps(str(library)) + " } }")
    gog = game(tmp_path / "gog")
    monkeypatch.setattr(paths, "WINDOWS", True)
    monkeypatch.setattr(paths, "_registry", lambda hive, key, value: {
        "SteamPath": None, "InstallPath": str(steam), "path": str(gog),
    }[value])
    assert inspect(auth_client)["source"] == "STEAM"
    result = upload(auth_client, "game.url", b"[InternetShortcut]\r\nURL=steam://rungameid/413150\r\n")
    assert result.status_code == 200 and result.json()["gameDir"] == str(target)
    target.rename(library / "old")
    assert inspect(auth_client)["source"] == "GOG"


def _link(target: str, *, unicode: bool, info: bool = True) -> bytes:
    header = bytearray(76)
    struct.pack_into("<I", header, 0, 76)
    header[4:20] = UUID("00021401-0000-0000-c000-000000000046").bytes_le
    struct.pack_into("<I", header, 20, 1 | (2 if info else 8) | (128 if unicode else 0))
    prefix = bytes(header) + b"\x02\0\0\0"
    if not info:
        return prefix + struct.pack("<H", len(target)) + target.encode("utf-16-le")
    ansi = target.encode("ascii", "replace") + b"\0"
    wide = target.encode("utf-16-le") + b"\0\0" if unicode else b""
    offset = 36 if unicode else 28
    volume = struct.pack("<IIII", 17, 3, 1, 16) + b"\0"
    base = offset + len(volume)
    suffix = base + len(ansi)
    size = suffix + 1 + len(wide) + (2 if unicode else 0)
    link = struct.pack("<7I", size, offset, 1, offset, base, 0, suffix)
    if unicode:
        link += struct.pack("<II", suffix + 1, suffix + 1 + len(wide))
    return prefix + link + volume + ansi + b"\0" + wide + (b"\0\0" if unicode else b"")


def test_local_shortcuts_never_execute_targets(auth_client: ApiClient, tmp_path: Path) -> None:
    for wide, info in [(False, True), (True, True), (True, False)]:
        root = game(tmp_path / ("餐厅" if wide else "Farm") / str(info))
        link = _link(str(root / "Stardew Valley.exe"), unicode=wide, info=info)
        result = upload(auth_client, "game.LNK", link)
        assert result.status_code == 200
        assert result.json()["gameDir"] == str(root)
    root = game(tmp_path / "Test Valley")
    target = root / "StardewModdingAPI.exe"
    target.touch()
    shortcut = tmp_path / "farm.url"
    shortcut.write_text("[InternetShortcut]\nURL=" + target.as_uri(), encoding="utf-8-sig")
    assert choose(auth_client, shortcut).json()["gameDir"] == str(root)
    assert upload(auth_client, "farm.url", shortcut.read_bytes()).json()["gameDir"] == str(root)


@pytest.mark.parametrize("encoding", ["gbk", "utf-16", "utf-8"])
def test_url_shortcut_with_a_chinese_icon_path(
    auth_client: ApiClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, encoding: str
) -> None:
    # Windows may save the unrelated IconFile line in the system code page.
    from pelican_town_specials.application import stardew_paths as paths

    steam = tmp_path / "steam"
    target = game(steam / "steamapps" / "common" / "Stardew Valley")
    monkeypatch.setattr(paths, "WINDOWS", True)
    monkeypatch.setattr(paths, "_registry", lambda hive, key, value: str(steam) if value == "InstallPath" else None)
    text = "[InternetShortcut]\r\nIconFile=D:\\游戏\\steam\\a.ico\r\nURL=steam://rungameid/413150\r\n"
    result = upload(auth_client, "星露谷.url", text.encode(encoding))
    assert result.status_code == 200 and result.json()["gameDir"] == str(target)


@pytest.mark.parametrize(("version", "outdated"), [
    ("2.0.0", True), ("2.8.9", True), ("1.30", True), ("2.9", False), ("2.9.0", False),
    ("2.10.0", False), ("3.0.0-beta.1", False), (None, False), ("unknown", False),
])
def test_content_patcher_below_the_pack_minimum_is_outdated(
    auth_client: ApiClient, tmp_path: Path, version: str | None, outdated: bool
) -> None:
    root = game(tmp_path / "farm")
    folder = root / "Mods" / "ContentPatcher"
    folder.mkdir(parents=True)
    (folder / "manifest.json").write_text(json.dumps({"UniqueID": "Pathoschild.ContentPatcher", "Version": version}))
    view = choose(auth_client, root).json()
    assert view["contentPatcherInstalled"] and view["contentPatcherVersion"] == version
    assert view["contentPatcherOutdated"] is outdated


def test_invalid_input_keeps_previous_selection(auth_client: ApiClient, tmp_path: Path) -> None:
    mods = tmp_path / "Mods"
    mods.mkdir()
    saved = choose(auth_client, mods).json()
    assert saved["detected"] and not saved["gameExeFound"]
    for bad in (tmp_path, tmp_path / "missing", "../Mods", r"\\host\share\Mods", "https://example.com"):
        result = choose(auth_client, bad)
        assert result.status_code == 422 and result.json()["error"]["code"] == "PTS_STARDEW_DIR_INVALID"
    for name, data in (
        ("broken.lnk", _link("bad", unicode=True)[:82]), ("text.lnk", b"fake"),
        ("run.exe", b"bad"), ("bad.url", b"URL=https://example.com"),
        ("other.url", b"URL=steam://rungameid/1"), ("net.url", b"URL=file://server/share/Mods"),
    ):
        assert upload(auth_client, name, data).status_code == 422
    assert upload(auth_client, "large.url", bytes(1024 * 1024 + 1)).status_code == 413
    assert inspect(auth_client) == saved
    assert auth_client.client.put(f"{BASE}/install-path", json={"path": str(mods)}).status_code == 403


@pytest.fixture
def exported(services: ApiServices, auth_client: ApiClient) -> str:
    dish = _seed_archived_dish(services.archive_repository, services.asset_store, "ask-gus-dish", "seed-1")
    response = auth_client.client.post(
        "/api/v1/exports", headers={**auth_client.mutation_headers, "Idempotency-Key": "install-test"},
        json=_export_body([dish.dish_id]),
    )
    assert response.status_code == 201
    return f"/api/v1/exports/{response.json()['exportId']}/install-to-mods"


def install(api: ApiClient, route: str):
    return api.client.post(route, headers=api.mutation_headers)


def test_install_and_replace_only_this_pack(
    exported: str, auth_client: ApiClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    missing = install(auth_client, exported)
    assert missing.status_code == 409
    assert missing.json()["error"]["code"] == "PTS_STARDEW_DIR_NOT_CONFIGURED"
    root = game(tmp_path / "farm")
    choose(auth_client, root)
    installed = install(auth_client, exported)
    assert installed.status_code == 200
    view = installed.json()
    mods = root / "Mods"
    folder = mods / view["packFolderName"]
    assert folder == Path(view["installedPath"])
    assert (folder / "manifest.json").is_file() and (folder / "assets" / "objects.png").is_file()
    assert view["environment"] == inspect(auth_client) and not view["replacedExisting"]
    (folder / "obsolete.txt").touch()
    sibling = mods / "Other" / "keep.txt"
    sibling.parent.mkdir()
    sibling.write_bytes(b"keep")
    assert install(auth_client, exported).json()["replacedExisting"]
    assert not (folder / "obsolete.txt").exists()
    assert sibling.read_bytes() == b"keep" and not list(mods.glob(".pts-*"))
    opened: list[Path] = []
    monkeypatch.setattr(auth_client.client.app.state.stardew_install_service, "_open_folder", opened.append)
    assert install(auth_client, f"{BASE}/open-mods-folder").status_code == 204
    assert opened == [mods]
    (folder / "manifest.json").write_text('{"UniqueID":"Other.Mod"}')
    assert install(auth_client, exported).status_code == 409
    assert json.loads((folder / "manifest.json").read_bytes())["UniqueID"] == "Other.Mod"


@pytest.mark.parametrize("parent", ["FamilyMenu-1.0.0", "same"])
def test_a_copy_in_another_folder_blocks_a_second_install(
    exported: str, auth_client: ApiClient, tmp_path: Path, parent: str
) -> None:
    # SMAPI skips every copy of a mod when two folders share its UniqueID.
    root = game(tmp_path / "farm")
    choose(auth_client, root)
    target = Path(install(auth_client, exported).json()["installedPath"])
    nested = target.parent / (target.name if parent == "same" else parent) / target.name
    moved = target.rename(tmp_path / "moved")
    nested.parent.mkdir()
    moved.rename(nested)
    result = install(auth_client, exported)
    assert result.status_code == 409
    assert result.json()["error"]["code"] == "PTS_STARDEW_PACK_DUPLICATE"
    assert result.json()["error"]["details"] == {"folder": str(nested.relative_to(root / "Mods"))}
    assert (nested / "manifest.json").is_file() and not (target / "manifest.json").exists()
    nested.rename(tmp_path / "removed")
    nested.parent.rmdir()
    assert install(auth_client, exported).status_code == 200


def test_recognizes_the_same_menu_already_in_mods(
    exported: str, services: ApiServices, auth_client: ApiClient, tmp_path: Path
) -> None:
    def installed(route: str = exported) -> bool:
        response = auth_client.client.get(
            route.replace("install-to-mods", "install-status"), headers=auth_client.session_headers
        )
        assert response.status_code == 200
        return response.json()["installed"]

    assert not installed()  # no game chosen yet
    root = game(tmp_path / "farm")
    choose(auth_client, root)
    assert not installed()
    target = Path(install(auth_client, exported).json()["installedPath"])
    assert installed()
    (target / "config.json").write_text("{}")
    assert installed()

    # Packing the unchanged menu again gives the same mod. A changed one is an update.
    dish = services.archive_repository.list_active()[0]
    for key, version, same in (("again", None, True), ("changed", "9.9.9", False)):
        body = _export_body([dish.dish_id])
        if version:
            body["version"] = version
        response = auth_client.client.post(
            "/api/v1/exports", headers={**auth_client.mutation_headers, "Idempotency-Key": key}, json=body
        )
        assert response.status_code == 201
        route = f"/api/v1/exports/{response.json()['exportId']}/install-to-mods"
        assert route != exported and installed(route) is same

    # One copy unpacked by hand into its own folder still loads; two copies do not.
    nested = target.parent / "FamilyMenu" / target.name
    nested.parent.mkdir()
    target.rename(nested)
    assert installed()
    shutil.copytree(nested, target)
    assert not installed()
    shutil.rmtree(nested.parent)
    assert installed()

    sprite = target / "assets" / "objects.png"
    original = sprite.read_bytes()
    sprite.write_bytes(original[:-1] + bytes([original[-1] ^ 1]))
    assert not installed()
    sprite.unlink()
    assert not installed()
    shutil.rmtree(target)
    assert not installed()


def test_launch_opens_only_smapi_in_the_selected_game(
    auth_client: ApiClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from pelican_town_specials.application import stardew_launch

    started: list[Path] = []
    running: set[str] = set()
    monkeypatch.setattr(stardew_launch, "_start", started.append)
    monkeypatch.setattr(stardew_launch, "_process_names", lambda: running)

    def launch(**kwargs):
        response = auth_client.client.post(f"{BASE}/launch-game", headers=auth_client.mutation_headers, **kwargs)
        return response.status_code, response.json()["error"]["code"] if response.content else None

    assert launch() == (409, "PTS_STARDEW_DIR_NOT_CONFIGURED")
    root = game(tmp_path / "farm")
    choose(auth_client, root)
    assert launch() == (409, "PTS_STARDEW_SMAPI_MISSING")
    smapi = root / "StardewModdingAPI.exe"
    smapi.touch()
    for name in ("stardewmoddingapi.exe", "stardew valley.exe"):
        running.add(name)
        assert launch() == (409, "PTS_STARDEW_GAME_RUNNING")
        running.clear()
    assert started == []
    # The page cannot choose a program or its arguments.
    assert launch(json={"path": "C:/Windows/notepad.exe", "args": "x"}) == (204, None)
    assert started == [smapi]
    assert auth_client.client.post(f"{BASE}/launch-game").status_code == 403

    def blocked(_: Path) -> None:
        raise PermissionError("blocked by policy")

    monkeypatch.setattr(stardew_launch, "_start", blocked)
    assert launch() == (500, "PTS_STARDEW_LAUNCH_FAILED")


@pytest.mark.skipif(os.name != "nt", reason="reads the Windows process list")
def test_process_names_include_this_interpreter() -> None:
    import sys

    from pelican_town_specials.application import stardew_launch

    assert Path(sys._base_executable).name.lower() in stardew_launch._process_names()  # type: ignore[attr-defined]


def test_rollback_after_backup(
    exported: str, auth_client: ApiClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = game(tmp_path / "farm")
    choose(auth_client, root)
    target = Path(install(auth_client, exported).json()["installedPath"])
    marker = target / "keep.txt"
    marker.write_bytes(b"old")
    replace = os.replace

    def interrupt(src: Path, dst: Path) -> None:
        if Path(dst) == target and Path(src).name == target.name:
            raise OSError("simulated failure")
        replace(src, dst)

    monkeypatch.setattr(os, "replace", interrupt)
    assert install(auth_client, exported).status_code == 500
    assert marker.read_bytes() == b"old" and not list(target.parent.glob(".pts-*"))


def test_blocked_rollback_keeps_the_previous_pack(
    exported: str, auth_client: ApiClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = game(tmp_path / "farm")
    choose(auth_client, root)
    target = Path(install(auth_client, exported).json()["installedPath"])
    (target / "keep.txt").write_bytes(b"old")
    replace = os.replace

    def block_destination(src: Path, dst: Path) -> None:
        if Path(dst) == target:
            raise PermissionError("simulated directory lock")
        replace(src, dst)

    monkeypatch.setattr(os, "replace", block_destination)
    assert install(auth_client, exported).status_code == 500
    backup, = target.parent.glob(".pts-install-tmp-*/previous/keep.txt")
    assert backup.read_bytes() == b"old"


def test_only_successful_exports_are_installable(
    exported: str, auth_client: ApiClient, tmp_path: Path
) -> None:
    choose(auth_client, game(tmp_path / "farm"))
    repository = auth_client.client.app.state.export_repository
    record = repository.get(UUID(exported.split("/")[-2]))
    repository.save(record.model_copy(update={"status": ExportStatus.FAILED}))
    assert install(auth_client, exported).status_code == 409
    assert install(auth_client, exported.replace(str(record.export_id), str(uuid4()))).status_code == 404


def test_reject_unsafe_entries_before_writing(
    exported: str, auth_client: ApiClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from pelican_town_specials.application import stardew_pack

    root = game(tmp_path / "farm")
    choose(auth_client, root)
    client = auth_client.client
    service = client.app.state.export_service
    key = UUID(exported.split("/")[-2])
    with service.download_export(key) as source:
        original = source.read()
    with ZipFile(io.BytesIO(original)) as zip_file:
        prefix = zip_file.namelist()[0].split("/")[0]
    for name in ("../outside.png", "/absolute.png", "C:/bad.png", "Other/file.json", f"{prefix}/../escape.png",
                 f"{prefix}/a\\b.png", f"{prefix}/file:stream", f"{prefix}/CON.txt", f"{prefix}/link.png"):
        stream = io.BytesIO(original)
        with ZipFile(stream, "a") as archive:
            info = ZipInfo(name)
            if name.endswith("link.png"):
                info.external_attr = (stat.S_IFLNK | 0o777) << 16
            archive.writestr(info, b"bad")
        # ZipInfo normalizes backslashes on Windows when *writing* an entry.
        data = stream.getvalue().replace(b"a/b.png", b"a\\b.png")
        monkeypatch.setattr(service, "download_export", lambda _, payload=data: io.BytesIO(payload))
        result = install(auth_client, exported)
        assert result.status_code == 422 and result.json()["error"]["code"] == "PTS_STARDEW_ZIP_INVALID", name
    monkeypatch.setattr(service, "download_export", lambda _: io.BytesIO(original))
    with monkeypatch.context() as limits:
        limits.setattr(stardew_pack, "MAX_ENTRIES", 2)
        assert install(auth_client, exported).status_code == 422
    monkeypatch.setattr(stardew_pack, "MAX_UNPACKED_BYTES", 64)
    assert install(auth_client, exported).status_code == 422
    assert not (root / "Mods").exists()
    assert not (root / "outside.png").exists()


def test_same_name_folder_appearing_during_extraction_is_preserved(
    exported: str, auth_client: ApiClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = game(tmp_path / "farm")
    choose(auth_client, root)
    copy = shutil.copyfileobj
    sibling: list[Path] = []

    def copy_then_create(source, output, length) -> None:
        copy(source, output, length)
        if not sibling:
            relative = Path(output.name).relative_to(root / "Mods")
            marker = root / "Mods" / relative.parts[1] / "other.txt"
            marker.parent.mkdir()
            marker.write_bytes(b"unrelated")
            sibling.append(marker)

    monkeypatch.setattr(shutil, "copyfileobj", copy_then_create)
    assert install(auth_client, exported).status_code == 409
    assert sibling[0].read_bytes() == b"unrelated"
    assert not list((root / "Mods").glob(".pts-*"))
