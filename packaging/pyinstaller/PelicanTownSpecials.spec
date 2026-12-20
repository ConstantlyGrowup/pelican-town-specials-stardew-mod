# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller onedir spec for Pelican Town Specials (Windows).

Build layout (contents_directory disabled so the bundle matches the
launcher's frozen expectations):

    dist/PelicanTownSpecials-windows-x64/
        PelicanTownSpecials.exe
        frontend/dist/       <- Vite production build (launcher static dir)
        resources/           <- vanilla catalogs (catalog loader)
        pelican_town_specials/...  <- Python package and dependencies

The spec consumes the already-built ``frontend/dist`` and the repo
``resources`` directory; both are gitignored build inputs. Version metadata
comes from ``version_info.txt``.
"""

import os
from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs

repo_root = os.path.abspath(os.path.join(SPECPATH, "..", ".."))
backend_src = os.path.join(repo_root, "backend", "src")
ingredient_rag_resources = os.path.join(
    repo_root, "output", "m14-task65", "ingredient-rag-spm"
)
ingredient_rag_files = [
    "model-int8.onnx",
    "sentencepiece.bpe.model",
    "ingredient-vectors.f32",
    "ingredient-index.manifest.json",
]
missing_ingredient_rag_files = [
    filename
    for filename in ingredient_rag_files
    if not os.path.isfile(os.path.join(ingredient_rag_resources, filename))
]
if missing_ingredient_rag_files:
    raise FileNotFoundError(
        "Missing built ingredient-RAG resources: "
        + ", ".join(missing_ingredient_rag_files)
    )

ort_binaries = collect_dynamic_libs("onnxruntime")

# Desktop window shell (pywebview + Edge WebView2 via pythonnet). The package
# hooks normally cover these, but collect them explicitly so a frozen EXE never
# starts without WebView2Loader.dll, the WebView2 WinForms assemblies,
# Python.Runtime.dll or ClrLoader.dll. Duplicates are de-duplicated by PyInstaller.
webview_binaries = (
    collect_dynamic_libs("webview")
    + collect_dynamic_libs("pythonnet")
    + collect_dynamic_libs("clr_loader")
)
webview_datas = (
    collect_data_files("webview", subdir="lib")
    + collect_data_files("webview", subdir="js")
    + collect_data_files("pythonnet")
    + collect_data_files("clr_loader")
)
if not any(
    os.path.basename(source).lower() == "webview2loader.dll"
    for source, _destination in webview_binaries + webview_datas
):
    raise FileNotFoundError("pywebview WebView2Loader.dll was not found for bundling")

datas = [
    (os.path.join(repo_root, "frontend", "dist"), "frontend/dist"),
    (os.path.join(repo_root, "resources"), "resources"),
    (ingredient_rag_resources, "resources/ingredient-rag"),
    # Tech Pack T5A: the desktop window loads its taskbar/title icon at runtime.
    (os.path.join(repo_root, "packaging", "assets", "pelican-town-specials.ico"), "assets"),
    # SIL OFL: the pixel font's licences ship with the bundle.
    (os.path.join(repo_root, "frontend", "src", "assets", "fonts", "OFL.txt"), "licenses/fusion-pixel"),
    (os.path.join(repo_root, "frontend", "src", "assets", "fonts", "LICENSES"), "licenses/fusion-pixel/LICENSES"),
] + webview_datas

a = Analysis(
    [os.path.join(SPECPATH, "pts_entry.py")],
    pathex=[backend_src],
    binaries=ort_binaries + webview_binaries,
    datas=datas,
    hiddenimports=[
        "onnxruntime.capi._pybind_state",
        "onnxruntime.capi.onnxruntime_pybind11_state",
        "sentencepiece",
        "webview.platforms.winforms",
        "webview.platforms.edgechromium",
        "clr",
        "clr_loader",
        "pythonnet",
    ],
    hookspath=[],
    runtime_hooks=[os.path.join(SPECPATH, "rthook_fix_stdio.py")],
    excludes=[
        # Evaluation/build-only libraries can be installed in a developer's
        # shared environment; none belongs in the production CPU onedir.
        "torch",
        "torchvision",
        "torchaudio",
        "tensorflow",
        "scipy",
        "sklearn",
        "sentence_transformers",
        "transformers",
        "huggingface_hub",
        "onnx",
        "tokenizers",
        "datasets",
        # Dev/test tooling that must never reach the user bundle.
        "IPython",
        "jupyter_client",
        "jupyter",
        "notebook",
        "jedi",
        "parso",
        "mypy",
        "pytest",
        "respx",
        "prompt_toolkit",
        "zmq",
        "tornado",
        "IPython.core",
        "IPython.terminal",
        "IPython.lib",
    ],
    noarchive=False,
    optimize=0,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="PelicanTownSpecials",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    contents_directory=".",
    icon=os.path.join(repo_root, "packaging", "assets", "pelican-town-specials.ico"),
    version=os.path.join(SPECPATH, "version_info.txt"),
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name="PelicanTownSpecials-windows-x64",
)
