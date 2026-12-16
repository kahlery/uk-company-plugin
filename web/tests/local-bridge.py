#!/usr/bin/env python3
"""Tests for `ukco local` (the read-only bridge between ~/.ukco and the website's /local page).
   python3 tests/local-bridge.py      (made-up data in a temporary UKCO_HOME; never touches ~/.ukco)"""
import http.client
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

UKCO = Path(__file__).resolve().parents[2] / "scripts" / "ukco.py"
SITE = "https://ukcompany.vafaill.co.uk"
failures = 0


def check(name, cond):
    global failures
    print(("ok - " if cond else "FAIL: ") + name)
    failures += 0 if cond else 1


def make_home(root: Path) -> Path:
    home = root / "home"
    c = home / "companies" / "acme-ltd"
    (c / "knowledge").mkdir(parents=True)
    (c / ".conflicts").mkdir()
    (c / "profile.json").write_text(json.dumps({"name": "Acme Ltd", "number": "12345678", "incorporation_date": "2023-04-03"}))
    (c / "knowledge" / "INDEX.md").write_text("# Company knowledge\n## Open actions\n- file VAT\n")
    (c / ".conflicts" / "x.md.cloud-v2").write_text("conflict copy")
    (home / "config.json").write_text(json.dumps({"active": "acme-ltd"}))
    (root / "secret.txt").write_text("outside the store")
    try:
        os.symlink(root / "secret.txt", c / "knowledge" / "link.md")
    except OSError:
        pass
    return home


def start(home: Path, extra_env=None):
    env = {**os.environ, "UKCO_HOME": str(home), "UKCO_NO_BROWSER": "1", **(extra_env or {})}
    env.pop("UKCO_DEV", None) if not (extra_env or {}).get("UKCO_DEV") else None
    p = subprocess.Popen([sys.executable, str(UKCO), "local", "--no-browser"], env=env, stdout=subprocess.PIPE, text=True)
    for _ in range(50):
        line = p.stdout.readline()
        m = re.search(r"/local#port=(\d+)&token=([\w-]+)", line)
        if m:
            return p, int(m.group(1)), m.group(2)
    p.kill()
    raise SystemExit("bridge did not start")


def req(port, path, token=None, method="GET", origin=None, host=None, headers=None):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    h = {"Host": host or f"127.0.0.1:{port}", **(headers or {})}
    if token:
        h["Authorization"] = f"Bearer {token}"
    if origin:
        h["Origin"] = origin
    c.request(method, path, headers=h)
    r = c.getresponse()
    body = r.read()
    c.close()
    try:
        data = json.loads(body) if body else None
    except ValueError:
        data = None
    return r.status, {k.lower(): v for k, v in r.getheaders()}, data


def main():
    with tempfile.TemporaryDirectory() as t:
        root = Path(t)
        home = make_home(root)
        p, port, tok = start(home)
        try:
            check("token is 32 random bytes (43 url-safe chars)", len(tok) >= 43)
            check("no token is refused", req(port, "/api/health")[0] == 401)
            check("wrong token is refused", req(port, "/api/health", "x" * 43)[0] == 401)
            s, _, d = req(port, "/api/health", tok)
            check("right token works", s == 200 and d["ok"])
            s, _, d = req(port, "/api/companies", tok)
            check("lists companies", s == 200 and [c["company"] for c in d["companies"]] == ["acme-ltd"])
            s, _, d = req(port, "/api/companies/acme-ltd", tok)
            paths = [f["path"] for f in d["files"]]
            check("company summary with profile and deadlines", s == 200 and d["profile"]["name"] == "Acme Ltd" and len(d["deadlines"]) > 0)
            check("file list skips .conflicts and symlinks", "knowledge/INDEX.md" in paths and not any(".conflicts" in x or "link.md" in x for x in paths))
            s, _, d = req(port, "/api/companies/acme-ltd/file?path=knowledge/INDEX.md", tok)
            check("reads a file", s == 200 and "file VAT" in d["content"])
            for bad in ["../config.json", "..%2Fconfig.json", "knowledge/../../config.json", "/etc/passwd", "%2Fetc%2Fpasswd",
                        "knowledge/link.md", ".conflicts/x.md.cloud-v2", "knowledge\\..\\..\\config.json", ""]:
                check(f"traversal blocked: {bad!r}", req(port, f"/api/companies/acme-ltd/file?path={bad}", tok)[0] == 404)
            for bad in ["..", "%2E%2E", "..%2Fhome", "ACME-LTD", "nope"]:
                check(f"bad company blocked: {bad!r}", req(port, f"/api/companies/{bad}", tok)[0] == 404)
            check("read-only: POST refused", req(port, "/api/companies", tok, method="POST")[0] == 405)
            check("read-only: DELETE refused", req(port, "/api/companies/acme-ltd/file?path=knowledge/INDEX.md", tok, method="DELETE")[0] == 405)

            s, h, _ = req(port, "/api/health", tok, origin=SITE)
            check("CORS: website origin allowed", s == 200 and h.get("access-control-allow-origin") == SITE)
            s, h, _ = req(port, "/api/health", tok, origin="https://evil.example")
            check("CORS: other origin refused", s == 403 and "access-control-allow-origin" not in h)
            s, h, _ = req(port, "/api/health", tok, origin="http://localhost:4173")
            check("CORS: localhost refused without UKCO_DEV", s == 403)
            s, h, _ = req(port, "/api/companies", method="OPTIONS", origin=SITE, headers={
                "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization",
                "Access-Control-Request-Private-Network": "true"})
            check("PNA preflight answered", s == 204 and h.get("access-control-allow-private-network") == "true"
                  and h.get("access-control-allow-origin") == SITE and "authorization" in h.get("access-control-allow-headers", "").lower())
            s, h, _ = req(port, "/api/companies", method="OPTIONS", origin="https://evil.example", headers={
                "Access-Control-Request-Method": "GET", "Access-Control-Request-Private-Network": "true"})
            check("preflight from other origin refused", s == 403 and "access-control-allow-private-network" not in h)
            check("DNS rebinding: other Host refused", req(port, "/api/health", tok, host=f"evil.example:{port}")[0] == 403)

            lan = None
            try:
                with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as u:
                    u.connect(("192.0.2.1", 9))  # no packet is sent; just picks the LAN address
                    lan = u.getsockname()[0]
            except OSError:
                pass
            if lan and not lan.startswith("127."):
                try:
                    socket.create_connection((lan, port), timeout=2).close()
                    check("not reachable from the network", False)
                except OSError:
                    check("not reachable from the network", True)
        finally:
            p.terminate()
            p.wait(5)

        p, port, tok = start(home, {"UKCO_DEV": "1"})
        try:
            s, h, _ = req(port, "/api/health", tok, origin="http://localhost:4173")
            check("UKCO_DEV=1 allows http://localhost", s == 200 and h.get("access-control-allow-origin") == "http://localhost:4173")
        finally:
            p.terminate()
            p.wait(5)

        p, port, tok = start(home, {"UKCO_LOCAL_IDLE_SECONDS": "1"})
        try:
            p.wait(10)
            check("stops by itself when idle", p.returncode == 0)
        except subprocess.TimeoutExpired:
            p.kill()
            check("stops by itself when idle", False)

    print("all passed" if not failures else f"{failures} failed")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
