"""Prepare a locked project outside the trusted plotting environment."""

import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
from importlib import metadata
from pathlib import Path

from isolation import windows


def run_full(base, records):
    if sys.platform != "win32":
        raise RuntimeError(
            "完整科研模式需要 Windows AppContainer。其他系统请使用轻量模式。"
        )
    env_root = Path(os.environ.get("DSHFW_ENV_ROOT", base / ".environments")).resolve()
    py = base / ".python-version"
    lock = base / "uv.lock"
    # No inherited uv configuration, local package paths, editable installs, or build hooks.
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.upper().startswith(("UV_", "PIP_", "PYTHON", "VIRTUAL_ENV"))
    }
    if "UV_CACHE_DIR" in os.environ:
        env["UV_CACHE_DIR"] = os.environ["UV_CACHE_DIR"]

    def uv(*args):
        return subprocess.run(
            ["uv", *args],
            cwd=base,
            env=env,
            check=True,
            stdout=subprocess.PIPE,
            encoding="utf-8",
            timeout=120,
            creationflags=subprocess.CREATE_NO_WINDOW,
        ).stdout.strip()

    flags = ["--no-config", "--no-build", "--no-sources", "--managed-python"]
    if not lock.exists():
        uv("lock", *flags, "--python", "3.13")
    lock_hash = hashlib.sha256(lock.read_bytes()).hexdigest()
    folder = env_root / lock_hash
    venv = folder / ".venv"
    env["UV_PROJECT_ENVIRONMENT"] = str(venv)
    python_version = py.read_text().strip() if py.exists() else "3.13"
    uv(
        "sync",
        "--locked",
        *flags,
        "--python",
        python_version,
        "--link-mode",
        "copy",
        "--no-install-project",
    )
    config = dict(
        line.split(" = ", 1)
        for line in (venv / "pyvenv.cfg").read_text(encoding="utf-8").splitlines()
        if " = " in line
    )
    home = Path(config["home"])
    (folder / "base.txt").write_text(str(home), encoding="utf-8")
    version = subprocess.check_output(
        [
            str(home / "python.exe"),
            "-I",
            "-S",
            "-c",
            "import platform;print(platform.python_version())",
        ],
        cwd=base,
        env=env,
        encoding="utf-8",
        creationflags=subprocess.CREATE_NO_WINDOW,
    ).strip()
    if py.exists() and version != python_version:
        raise ValueError("项目 Python 版本与锁定版本不一致")
    py.write_text(version + "\n", encoding="utf-8")
    packages = {
        dist.name: dist.version
        for dist in metadata.distributions(path=[str(venv / "Lib" / "site-packages")])
    }
    snapshot = {
        "python": version,
        "uv": uv("--version"),
        "system": platform.system(),
        "arch": platform.machine(),
        "isolation": "AppContainer",
        "packages": dict(sorted(packages.items())),
        "lock": lock_hash,
    }
    (base / "environment.json").write_text(
        json.dumps(snapshot, indent=2), encoding="utf-8"
    )
    with tempfile.TemporaryDirectory(dir=base) as temp:
        job = Path(temp)
        for name in ["analysis.py", "worker.py"]:
            shutil.copyfile(base / name, job / name)
        (job / "records.json").write_text(
            json.dumps(records, ensure_ascii=False), encoding="utf-8"
        )
        output = job / "output.json"
        output.touch()
        windows(folder, job)
        if not 0 < output.stat().st_size <= 16000000:
            raise ValueError("科研脚本未返回结果或结果过大")
        data = json.loads(output.read_text(encoding="utf-8"))
        if "error" in data:
            raise ValueError(data["error"])
        if set(data["mapped"]) != {str(r["id"]) for r in records}:
            raise ValueError("科研脚本返回的来源不完整")
        if type(data["grouped"]) is not bool or not isinstance(data["points"], list):
            raise ValueError("科研脚本返回的聚合结果无效")
        return data, snapshot
