"""Trial API key resources must be ignored and excluded from Git."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]

TRIAL_KEY_PATHS = (
    "resources/trial/trial_chat_api_key.txt",
    "resources/trial/trial_image_api_key.txt",
    "resources/trial/trial_api_key.txt",
)


def _tracked_files() -> list[str]:
    proc = subprocess.run(
        ["git", "ls-files"],
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    return [line for line in proc.stdout.splitlines() if line]


def test_trial_key_resources_are_not_tracked() -> None:
    violations = set(TRIAL_KEY_PATHS).intersection(_tracked_files())
    assert not violations, f"tracked trial key resources: {violations}"


@pytest.mark.parametrize("path", TRIAL_KEY_PATHS)
def test_trial_key_resource_is_gitignored(path: str) -> None:
    proc = subprocess.run(
        ["git", "check-ignore", "-q", path],
        cwd=REPO_ROOT,
        capture_output=True,
    )
    assert proc.returncode == 0, (
        f".gitignore must ignore {path} "
        f"(git check-ignore returned {proc.returncode})"
    )
