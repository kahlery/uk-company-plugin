#!/usr/bin/env python3
"""Cross-platform runner for the unattended uk-company jobs (used by the Windows Task Scheduler tasks).

    python scripts/run-job.py weekly    [--ukco-home DIR]
    python scripts/run-job.py mailwatch [--ukco-home DIR]

It does what scripts/weekly-run.sh and scripts/mailwatch-run.sh do on macOS/Linux (those stay the runners for
launchd/cron): same log directories, env vars (UKCO_HOME, CLAUDE_BIN, UKCO_MAILWATCH_MODEL), lock, model choice
and retry, tool allow/deny lists, log rotation, alert and failure notifications. Differences forced by Windows:
the prompt is fed to `claude -p` on stdin (a multi-KB argument with quotes/newlines does not survive cmd.exe when
claude is the npm `claude.cmd` shim), and notifications are Windows toasts. Standard library only.
"""
from __future__ import annotations

import datetime as dt
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

PLUGIN_DIR = Path(__file__).resolve().parent.parent
WIN = sys.platform == "win32"
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000) if WIN else 0


# ------------------------------------------------------------------ helpers
def notify(title: str, msg: str):
    msg = msg.replace('"', "'")
    try:
        if WIN:
            # Windows PowerShell 5.1 (not pwsh 7) can load the WinRT toast API without extra modules. The text goes
            # in through env vars so nothing needs quoting. Shown under the "Windows PowerShell" app id.
            ps = shutil.which("powershell.exe") or shutil.which("powershell")
            if not ps:
                return
            script = (
                "$ErrorActionPreference='Stop';"
                "[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime];"
                "$t=[Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent("
                "[Windows.UI.Notifications.ToastTemplateType]::ToastText02);"
                "$n=$t.GetElementsByTagName('text');"
                "[void]$n.Item(0).AppendChild($t.CreateTextNode($env:UKCO_TOAST_TITLE));"
                "[void]$n.Item(1).AppendChild($t.CreateTextNode($env:UKCO_TOAST_MSG));"
                "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("
                "'{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe')"
                ".Show([Windows.UI.Notifications.ToastNotification]::new($t))"
            )
            subprocess.run([ps, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
                           env={**os.environ, "UKCO_TOAST_TITLE": title, "UKCO_TOAST_MSG": msg},
                           stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           timeout=30, creationflags=NO_WINDOW)
        elif shutil.which("osascript"):
            subprocess.run(["osascript", "-e", f'display notification "{msg}" with title "{title}"'],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
        elif shutil.which("notify-send"):
            subprocess.run(["notify-send", title, msg], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           timeout=30)
    except Exception:
        pass  # a missing notification must never fail the job


def pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if WIN:  # os.kill(pid, 0) on Windows would send CTRL_C_EVENT; ask the kernel instead
        import ctypes
        k32 = ctypes.windll.kernel32
        h = k32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not h:
            return False
        try:
            code = ctypes.c_ulong()
            return bool(k32.GetExitCodeProcess(h, ctypes.byref(code))) and code.value == 259  # STILL_ACTIVE
        finally:
            k32.CloseHandle(h)
    try:
        os.kill(pid, 0)
        return True
    except PermissionError:
        return True
    except OSError:
        return False


def find_claude() -> str | None:
    c = os.environ.get("CLAUDE_BIN")
    if c:
        return c
    home = Path.home()
    if WIN:
        cands = [home / ".local" / "bin" / "claude.exe"]  # native installer
    else:
        cands = [home / ".local" / "bin" / "claude", Path("/opt/homebrew/bin/claude"), Path("/usr/local/bin/claude")]
    for p in cands:
        if p.is_file() and (WIN or os.access(p, os.X_OK)):
            return str(p)
    found = shutil.which("claude")  # on Windows this honours PATHEXT: claude.exe, else claude.cmd (npm shim)
    if not found and WIN and os.environ.get("APPDATA"):
        p = Path(os.environ["APPDATA"]) / "npm" / "claude.cmd"
        found = str(p) if p.is_file() else None
    return found


def python_cmd() -> str:
    """The python command Claude's Bash tool should use for the ukco CLI (also the allowedTools prefix):
    python3 on macOS/Linux; on Windows the first of python3 / python / py -3 that really runs (the Microsoft Store
    'python3' alias stub exits non-zero), so the CLI line in the prompt works in Git Bash."""
    if not WIN:
        return "python3"
    for name, extra in (("python3", []), ("python", []), ("py", ["-3"])):
        exe = shutil.which(name)
        if not exe:
            continue
        try:
            r = subprocess.run([exe, *extra, "-c", "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)"],
                               stdin=subprocess.DEVNULL, capture_output=True, timeout=30, creationflags=NO_WINDOW)
            if r.returncode == 0:
                return " ".join([name, *extra])
        except (OSError, subprocess.SubprocessError):
            pass
    return "python"


def console_python() -> str:
    """sys.executable, but python.exe instead of pythonw.exe (the task runs under pythonw to avoid a console window;
    a child whose output we capture should be the console build)."""
    exe = Path(sys.executable)
    if exe.name.lower() == "pythonw.exe" and (exe.parent / "python.exe").is_file():
        return str(exe.parent / "python.exe")
    return sys.executable


def posix_path(p: Path) -> str:
    """Forward slashes work in Git Bash, cmd and Python alike; quoted when there is a space."""
    s = p.as_posix()
    return f'"{s}"' if " " in s else s


def run_claude(claude: str, prompt: str, args: list[str], log: Path, cwd: Path) -> int:
    """Run `claude -p <args>` with the prompt on stdin, appending stdout+stderr to the log."""
    argv = [claude, "-p", *args]
    if WIN and claude.lower().endswith((".cmd", ".bat")):
        # A .cmd runs under cmd.exe: quote every argument and wrap the whole line (cmd /s strips the outer quotes),
        # so the commas/parentheses/asterisks in the tool lists are taken literally. No argument contains a quote.
        line = " ".join(f'"{a}"' for a in argv)
        cmd: str | list[str] = f'cmd.exe /d /s /c "{line}"'
    else:
        cmd = argv
    with open(log, "ab") as out:
        try:
            r = subprocess.run(cmd, input=prompt.encode("utf-8"), stdout=out, stderr=subprocess.STDOUT,
                               cwd=str(cwd), creationflags=NO_WINDOW)
            return r.returncode
        except OSError as e:
            out.write(f"could not start claude ({claude}): {e}\n".encode("utf-8"))
            return 127


def append(log: Path, text: str):
    with open(log, "a", encoding="utf-8") as f:
        f.write(text + "\n")


def read_log(log: Path) -> str:
    try:
        return log.read_bytes().decode("utf-8", errors="replace")
    except OSError:
        return ""


def rotate(log_dir: Path, keep: int):
    logs = sorted(log_dir.glob("*.log"), key=lambda p: p.stat().st_mtime, reverse=True)
    for p in logs[keep:]:
        try:
            p.unlink()
        except OSError:
            pass


def now_str() -> str:
    return dt.datetime.now().strftime("%a %d %b %Y %H:%M:%S")


def new_log(log_dir: Path) -> Path:
    log_dir.mkdir(parents=True, exist_ok=True)
    return log_dir / f"{dt.datetime.now().strftime('%Y-%m-%d_%H%M%S')}.log"


def ukco_cli(py: str) -> str:
    return f"{py} {posix_path(PLUGIN_DIR / 'scripts' / 'ukco.py')}"


# ------------------------------------------------------------------- weekly
def weekly(ukco_home: Path) -> int:
    title = "uk-company weekly update"
    log = new_log(ukco_home / "updates" / "logs")
    claude = find_claude()
    if not claude:
        log.write_text("claude CLI not found\n", encoding="utf-8")
        notify(title, "claude CLI not found - weekly update did not run")
        return 1
    py = python_cmd()
    prompt = (f"Run the weekly UK compliance update job now. Read "
              f"{posix_path(PLUGIN_DIR / 'skills' / 'weekly-update' / 'SKILL.md')} and follow it exactly. "
              f"Plugin directory: {posix_path(PLUGIN_DIR)}. UKCO_HOME: {posix_path(ukco_home)}. "
              f"The CLI is: {ukco_cli(py)}. Today is {dt.date.today().isoformat()}.")
    allowed = (f"Read,Write,Edit,Glob,Grep,WebFetch,WebSearch,Bash({py.split()[0]}:*),Bash(claude plugin:*),"
               "Bash(cp:*),Bash(mkdir:*),Bash(date:*),mcp__claude_ai_Gmail__send_message")
    log.write_text(f"== weekly update {now_str()} ==\n", encoding="utf-8")
    rc = run_claude(claude, prompt, ["--add-dir", str(ukco_home), "--allowedTools", allowed], log, PLUGIN_DIR)
    append(log, f"== exit {rc} {now_str()} ==")
    rotate(log.parent, 26)  # ~6 months
    if rc != 0 or "UKCO_FAILED" in read_log(log):
        notify(title, f"Weekly update failed or incomplete - see {log}")
        return 1
    return 0


# ---------------------------------------------------------------- mailwatch
MODEL_REJECTED = re.compile(r"model.*(not found|invalid|unknown|not available|does not exist)|invalid model", re.I)


def mailwatch(ukco_home: Path) -> int:
    title = "uk-company mail-watch"
    mw = ukco_home / "mailwatch"
    log_dir = mw / "logs"
    log = new_log(log_dir)
    lock = mw / "run.lock"
    model = os.environ.get("UKCO_MAILWATCH_MODEL") or "haiku"

    # --- lock: never run two at once (stale after 2 hours or if the owner process is gone)
    try:
        lock.mkdir()
    except FileExistsError:
        try:
            pid = int((lock / "pid").read_text(encoding="utf-8").strip() or 0)
        except (OSError, ValueError):
            pid = 0
        try:
            age = time.time() - lock.stat().st_mtime
        except OSError:
            age = 0
        if pid and pid_alive(pid) and age < 7200:
            with open(log_dir / "skipped.txt", "a", encoding="utf-8") as f:
                f.write(f"{now_str()} another mail-watch run is active (pid {pid}); skipping\n")
            return 0
        shutil.rmtree(lock, ignore_errors=True)
        try:
            lock.mkdir()
        except OSError:
            return 1
    try:
        (lock / "pid").write_text(str(os.getpid()), encoding="utf-8")
        return _mailwatch_locked(ukco_home, mw, log, model, title)
    finally:
        shutil.rmtree(lock, ignore_errors=True)


def _mailwatch_locked(ukco_home: Path, mw: Path, log: Path, model: str, title: str) -> int:
    claude = find_claude()
    if not claude:
        log.write_text("claude CLI not found\n", encoding="utf-8")
        notify(title, "claude CLI not found - mail-watch did not run")
        return 1
    py = python_cmd()
    start = dt.datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
    skill = (PLUGIN_DIR / "skills" / "mail-watch" / "SKILL.md").read_text(encoding="utf-8")
    prompt = (f"Run the hourly uk-company mail-watch job now, unattended. Follow the procedure below exactly.\n"
              f"Plugin directory: {posix_path(PLUGIN_DIR)}. UKCO_HOME: {posix_path(ukco_home)}. "
              f"The CLI is: {ukco_cli(py)}\nNow: {start} (local time).\n\n{skill}")
    allowed = (f"Read,Write,Edit,Glob,Grep,Bash({py.split()[0]}:*),mcp__claude_ai_Gmail__search_threads,"
               "mcp__claude_ai_Gmail__get_thread,mcp__claude_ai_Gmail__get_message")
    denied = ("WebFetch,WebSearch,mcp__claude_ai_Gmail__send_message,mcp__claude_ai_Gmail__reply,"
              "mcp__claude_ai_Gmail__forward,mcp__claude_ai_Gmail__create_draft,mcp__claude_ai_Gmail__update_draft")
    base = ["--add-dir", str(ukco_home), "--allowedTools", allowed, "--disallowedTools", denied]

    log.write_text(f"== mail-watch {now_str()} model={model} ==\n", encoding="utf-8")
    rc = run_claude(claude, prompt, ["--model", model, *base], log, ukco_home)
    if rc != 0 and MODEL_REJECTED.search(read_log(log)):
        append(log, f"== model '{model}' rejected; retrying with the default model ==")
        rc = run_claude(claude, prompt, base, log, ukco_home)
    append(log, f"== exit {rc} {now_str()} ==")
    rotate(log.parent, 48)  # ~2 days of hourly runs

    try:
        r = subprocess.run([console_python(), str(PLUGIN_DIR / "scripts" / "ukco.py"), "mailwatch", "alerts",
                            "--since", start], capture_output=True, stdin=subprocess.DEVNULL, timeout=120,
                           env={**os.environ, "PYTHONIOENCODING": "utf-8"}, creationflags=NO_WINDOW)
        alerts = r.stdout.decode("utf-8", errors="replace").strip()
    except (OSError, subprocess.SubprocessError):
        alerts = ""
    if alerts:
        lines = alerts.splitlines()
        n = sum(1 for l in lines if l.startswith("- "))
        notify(title, f"{n} new alert(s): {lines[0][22:162]} - run: ukco mailwatch alerts")

    text = read_log(log)
    if rc != 0 or "UKCO_FAILED" in text:
        m = re.search(r"UKCO_FAILED.*", text)
        reason = m.group(0)[:120] if m else f"exit {rc}"
        stamp = mw / ".last-failure-notice"  # notify on failure at most once every 12 hours
        if not stamp.exists() or time.time() - stamp.stat().st_mtime > 43200:
            notify(title, f"Mail-watch failed: {reason} - see {log}")
            stamp.touch()
        return 1
    return 0


# --------------------------------------------------------------------- main
def main(argv=None) -> int:
    import argparse
    p = argparse.ArgumentParser(prog="run-job", description="Run the uk-company weekly-update or mail-watch job.")
    p.add_argument("job", choices=["weekly", "mailwatch"])
    p.add_argument("--ukco-home", help="data directory (default: $UKCO_HOME or ~/.ukco)")
    a = p.parse_args(argv)
    ukco_home = Path(a.ukco_home or os.environ.get("UKCO_HOME") or Path.home() / ".ukco").expanduser()
    os.environ["UKCO_HOME"] = str(ukco_home)  # exported to claude and the ukco CLI, like the bash runners
    ukco_home.mkdir(parents=True, exist_ok=True)
    return weekly(ukco_home) if a.job == "weekly" else mailwatch(ukco_home)


if __name__ == "__main__":
    sys.exit(main())
