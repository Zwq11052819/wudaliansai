#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""verify.py — A-mode static bundle checks (no SSE, no backend API).

  1. build dist/ with src/build_site.py
  2. serve it with live/serve.py
  3. check relative data/live paths, manifest, ETag/304
  4. build a simulated next version and confirm manifest/index change
  5. restore the original build

Run: python live/verify.py
"""
import argparse
import importlib.util
import json
import re
import subprocess
import sys
import threading
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))

FAILS = []


def check(name, ok, detail=""):
    print(("  [ok] " if ok else "  [FAIL] ") + name + (f"  {detail}" if detail else ""))
    if not ok:
        FAILS.append(name)


def load_module(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def http(url, headers=None):
    req = urllib.request.Request(url, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            return response.status, dict(response.headers), response.read()
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers), exc.read()


def add_match(payload, home="Arsenal", away="Chelsea", date="2026-12-01"):
    pl = payload["leagues"][0]
    index = {team["en"]: i for i, team in enumerate(pl["teams"])}
    pl["matches"].append([date, index[home], index[away], 2, 1, 1.65, 1.10])
    pl["matches"].sort(key=lambda match: (match[0], match[1]))
    meta = payload["meta"]
    meta["asOf"] = date
    meta["matchCount"] += 1
    meta["resultCount"] = meta["matchCount"]
    meta["xgMatches"] += 1
    return payload


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "dist"))
    args = parser.parse_args()

    build_site = load_module(ROOT / "src" / "build_site.py", "build_site")
    serve = load_module(HERE / "serve.py", "serve")
    out = Path(args.out)

    print("1) build dist/")
    manifest, _ = build_site.build(out)
    print(f"   version={manifest['version']} asOf={manifest['asOf']} matches={manifest['matchCount']}")

    from http.server import ThreadingHTTPServer

    serve.ROOT = out.resolve()
    server = ThreadingHTTPServer(("127.0.0.1", 0), serve.Handler)
    server.daemon_threads = True
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{port}"
    print(f"\ntemporary static server: {base}\n")

    print("2) shell: split bundle and relative paths")
    status, headers, body = http(base + "/")
    html = body.decode("utf-8", "replace")
    check("index 200", status == 200, str(status))
    check("relative versioned data.js", bool(re.search(r'src="data\.js\?v=[0-9a-f]+"', html)))
    check("no absolute /data.js", 'src="/data.js"' not in html)
    check("no inline 900KB data", "window.FOOTBALL_DATA = {" not in html)
    check("relative live.js", 'src="live.js"' in html)
    check("manifest link via live.js", 'manifest.json' in (out / "live.js").read_text(encoding="utf-8"))
    check("no SSE/API in client", "/api/live" not in (out / "live.js").read_text(encoding="utf-8")
          and "/api/meta" not in (out / "live.js").read_text(encoding="utf-8"))
    check("html no-cache", "no-cache" in headers.get("Cache-Control", ""), headers.get("Cache-Control", ""))

    print("\n3) cache validators")
    status, headers, body = http(base + "/data.js")
    etag = headers.get("ETag")
    check("data.js 200 + ETag", status == 200 and bool(etag), etag or "")
    check("data.js short cache", "max-age=30" in headers.get("Cache-Control", ""))
    status, _, _ = http(base + "/data.js", {"If-None-Match": etag})
    check("data.js conditional -> 304", status == 304, str(status))
    status, _, body = http(base + "/manifest.json")
    remote_manifest = json.loads(body)
    check("manifest 200 + version", status == 200 and bool(remote_manifest.get("version")))
    check("manifest has asOf/matchCount", bool(remote_manifest.get("asOf")) and remote_manifest.get("matchCount", 0) > 0)
    check("manifest has squadAsOf", bool(remote_manifest.get("squadAsOf")))

    print("\n4) simulated next version")
    tmp_data = out / ".simulated.data.js"
    try:
        _, payload = build_site.load_payload(ROOT / "src" / "data.js")
        payload = add_match(payload)
        tmp_data.write_text(
            "/* simulated data for verify.py */\n"
            "window.FOOTBALL_DATA = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n",
            encoding="utf-8",
        )
        next_manifest, _ = build_site.build(out, tmp_data)
        check("version changed", next_manifest["version"] != manifest["version"])
        check("asOf advanced", next_manifest["asOf"] == "2026-12-01", str(next_manifest["asOf"]))
        check("match count +1", next_manifest["matchCount"] == manifest["matchCount"] + 1)
        next_html = (out / "index.html").read_text(encoding="utf-8")
        check("index references new version",
              f'data.js?v={next_manifest["version"]}' in next_html)
    finally:
        tmp_data.unlink(missing_ok=True)
        restored, _ = build_site.build(out)
        server.shutdown()

    print(f"\n5) restore: version={restored['version']} asOf={restored['asOf']} matches={restored['matchCount']}")
    check("restored version", restored["version"] == manifest["version"])

    print("\n6) crawlable static layer")
    static = subprocess.run(
        [sys.executable, str(ROOT / "src" / "build_static.py")],
        cwd=ROOT, capture_output=True, text=True,
    )
    check("build_static.py exit 0", static.returncode == 0, static.stderr[-300:] if static.returncode else "")
    check("robots.txt", (out / "robots.txt").exists())
    check("sitemap.xml", (out / "sitemap.xml").exists() and len((out / "sitemap.xml").read_text(encoding="utf-8")) > 1000)
    check("llms.txt", (out / "llms.txt").exists())
    check("league JSON", (out / "data" / "leagues.json").exists())
    check("UCL static page", (out / "leagues" / "ucl.html").exists())
    check("UCL team page", (out / "teams" / "ucl-rma.html").exists())
    teams_json = json.loads((out / "data" / "teams.json").read_text(encoding="utf-8"))
    check("coach in teams.json", any((t.get("coach") or "") for t in teams_json.get("teams", [])))
    check("coach on static team page", "主教练" in (out / "teams" / "ucl-rma.html").read_text(encoding="utf-8"))
    check("injury impact in teams.json", any(t.get("injuryImpact") for t in teams_json.get("teams", [])))
    check("injury impact on static page", "伤停影响" in (out / "teams" / "pl-ars.html").read_text(encoding="utf-8"))
    index_html = (out / "index.html").read_text(encoding="utf-8")
    check("index canonical", 'rel="canonical"' in index_html)
    check("index noscript summary", "<noscript>" in index_html and "静态页面索引" in index_html)
    check("index JSON-LD", "application/ld+json" in index_html)

    print("\nresult:", "all checks passed" if not FAILS else f"{len(FAILS)} failed: {FAILS}")
    return 0 if not FAILS else 1


if __name__ == "__main__":
    raise SystemExit(main())
