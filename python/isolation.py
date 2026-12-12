"""OS boundary for the untrusted CPython process. No unrestricted fallback."""

import ctypes
import hashlib
import os
import shutil
import subprocess
from pathlib import Path


def windows(env, jobdir):
    from _winapi import STARTF_USESHOWWINDOW
    from ctypes import wintypes as w

    ptr = ctypes.c_void_p
    size = ctypes.c_size_t
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    userenv = ctypes.WinDLL("userenv", use_last_error=True)
    advapi = ctypes.WinDLL("advapi32", use_last_error=True)

    class Startup(ctypes.Structure):
        _fields_ = [
            ("cb", w.DWORD),
            ("reserved", ptr),
            ("desktop", ptr),
            ("title", ptr),
            ("geometry", w.DWORD * 7),
            ("flags", w.DWORD),
            ("show", w.WORD),
            ("count", w.WORD),
            ("reserved2", ptr),
            ("stdin", ptr),
            ("stdout", ptr),
            ("stderr", ptr),
            ("attrs", ptr),
        ]

    class Process(ctypes.Structure):
        _fields_ = [
            ("handle", ptr),
            ("thread", ptr),
            ("pid", w.DWORD),
            ("tid", w.DWORD),
        ]

    class Capabilities(ctypes.Structure):
        _fields_ = [
            ("sid", ptr),
            ("caps", ptr),
            ("count", w.DWORD),
            ("reserved", w.DWORD),
        ]

    class Limits(ctypes.Structure):
        _fields_ = [
            ("times", ctypes.c_int64 * 2),
            ("flags", w.DWORD),
            ("min", size),
            ("max", size),
            ("processes", w.DWORD),
            ("affinity", size),
            ("priority", w.DWORD),
            ("scheduling", w.DWORD),
            ("counters", ctypes.c_uint64 * 6),
            ("memory", size),
            ("tail", size * 3),
        ]

    def check(ok):
        if not ok:
            raise ctypes.WinError(ctypes.get_last_error())

    def grant(path, access):
        subprocess.run(
            ["icacls", str(path), "/grant:r", f"*{sid_text.value}:{access}"],
            check=True,
            stdout=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )

    # Never change permissions of the user's interpreter, cache, or project sources.
    exe = env / "runtime" / "python.exe"
    if not exe.exists():
        import tempfile

        with tempfile.TemporaryDirectory(dir=env) as temp:
            target = Path(temp)
            home = Path((env / "base.txt").read_text(encoding="utf-8"))
            for pattern in ("python.exe", "*.dll"):
                for path in home.glob(pattern):
                    shutil.copy2(path, target / path.name)
            for name in ("Lib", "DLLs"):
                shutil.copytree(
                    home / name,
                    target / name,
                    ignore=shutil.ignore_patterns(
                        "site-packages", "__pycache__", "test", "tests"
                    ),
                )
            target.rename(exe.parent)

    sid = ptr()
    sid_text = w.LPWSTR()
    name = "DSH.Figure." + hashlib.sha256(str(env).encode()).hexdigest()[:32]
    hr = userenv.CreateAppContainerProfile(name, name, name, None, 0, ctypes.byref(sid))

    if hr != 0:
        raise RuntimeError("无法创建 AppContainer 身份 " + str(hr))
    try:
        check(advapi.ConvertSidToStringSidW(sid, ctypes.byref(sid_text)))
        grant(env, "(OI)(CI)RX")
        grant(exe.parent, "(OI)(CI)RX")
        grant(jobdir, "(OI)(CI)RX")
        grant(jobdir / "output.json", "W")
        subprocess.run(
            ["icacls", str(jobdir / "output.json"), "/setintegritylevel", "L"],
            check=True,
            stdout=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        caps = Capabilities(sid, None, 0, 0)
        length = size()
        kernel.InitializeProcThreadAttributeList(None, 1, 0, ctypes.byref(length))
        buf = ctypes.create_string_buffer(length.value)
        check(kernel.InitializeProcThreadAttributeList(buf, 1, 0, ctypes.byref(length)))
        check(
            kernel.UpdateProcThreadAttribute(
                buf, 0, 0x00020009, ctypes.byref(caps), ctypes.sizeof(caps), None, None
            )
        )
        startup = Startup(
            cb=ctypes.sizeof(Startup),
            flags=STARTF_USESHOWWINDOW,
            attrs=ctypes.addressof(buf),
        )
        proc = Process()
        kernel.CreateJobObjectW.restype = ptr
        job = ptr(kernel.CreateJobObjectW(None, None))
        check(job)
        try:
            limits = Limits(flags=0x2000 | 0x8 | 0x100, processes=1, memory=2 * 1024**3)
            check(
                kernel.SetInformationJobObject(
                    job, 9, ctypes.byref(limits), ctypes.sizeof(limits)
                )
            )
            args = [
                str(exe),
                "-I",
                "-S",
                "-B",
                "worker.py",
                str(env / ".venv" / "Lib" / "site-packages"),
            ]
            command = ctypes.create_unicode_buffer(subprocess.list2cmdline(args))
            variables = ctypes.create_unicode_buffer(
                "\0".join(
                    f"{k}={v}"
                    for k, v in sorted(
                        {
                            **{
                                k: os.environ[k]
                                for k in [
                                    "SystemRoot",
                                    "SystemDrive",
                                    "USERPROFILE",
                                    "LOCALAPPDATA",
                                    "APPDATA",
                                    "TEMP",
                                    "TMP",
                                    "windir",
                                    "ProgramData",
                                    "PUBLIC",
                                ]
                                if k in os.environ
                            },
                            "OPENBLAS_NUM_THREADS": "1",
                            "OMP_NUM_THREADS": "1",
                        }.items()
                    )
                )
                + "\0"
            )
            check(
                kernel.CreateProcessW(
                    str(exe),
                    command,
                    None,
                    None,
                    False,
                    0x80000 | 0x400 | 0x4 | subprocess.CREATE_NO_WINDOW,
                    variables,
                    str(jobdir),
                    ctypes.byref(startup),
                    ctypes.byref(proc),
                )
            )
            handle = ptr(proc.handle)
            try:
                check(kernel.AssignProcessToJobObject(job, handle))
                check(kernel.ResumeThread(ptr(proc.thread)) != -1)
                if kernel.WaitForSingleObject(handle, 60000) != 0:
                    raise TimeoutError("科研脚本超过 60 秒")
                code = w.DWORD()
                check(kernel.GetExitCodeProcess(handle, ctypes.byref(code)))
                if code.value:
                    raise RuntimeError(
                        f"AppContainer 中的 Python 退出 ({code.value:#x})"
                    )
            finally:
                kernel.TerminateProcess(handle, 1)
                kernel.CloseHandle(ptr(proc.thread))
                kernel.CloseHandle(handle)
        finally:
            kernel.CloseHandle(job)
            kernel.DeleteProcThreadAttributeList(buf)
    finally:
        kernel.LocalFree(sid_text)
        advapi.FreeSid(sid)
        userenv.DeleteAppContainerProfile(name)
