#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
pipeline.py —— 一条命令跑完"拉数据 -> 编译 -> 发布拆分包"

  python live/pipeline.py                  # 全流程（五大联赛 + 欧冠，会覆盖 data/raw）
  python live/pipeline.py --skip-fetch     # 只用本地已有数据重新构建
  python live/pipeline.py --full           # 同时刷新球员/阵容/伤停/中文名（富化失败不阻断）
  python live/pipeline.py --loop 300       # 每 300 秒跑一次（本地演示用；生产建议 cron）

A 档生产：GitHub Actions 每 12 小时跑一次本脚本，把 dist/ 发布到 GitHub Pages；
浏览器轮询 manifest.json。详见 live/README.md。
"""

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "dist" / "manifest.json"


def read_manifest():
    try:
        return json.loads(MANIFEST.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def run(script, *args):
    cmd = [sys.executable, str(ROOT / script), *[str(a) for a in args]]
    print("$", " ".join(cmd))
    return subprocess.run(cmd, cwd=ROOT).returncode


def once(skip_fetch, full=False):
    before = read_manifest()
    if full and not skip_fetch:
        # Enrichment is best effort: a blocked ESPN/FotMob/translation endpoint must
        # not stop the match-results build. Existing raw JSON is reused on failure.
        for script in ("src/fetch_players.py", "src/fetch_squads.py", "src/fetch_coaches.py", "src/fetch_coach_names_zh.py", "src/fetch_names_zh.py"):
            code = run(script)
            if code != 0:
                print(f"警告：{script} 返回 {code}，保留上一版富化数据继续构建")
    steps = []
    if not skip_fetch:
        # Fixtures use a 3-day cache; the daily pipeline only refreshes them
        # when the cache is stale, so the upcoming-week board updates every
        # third calendar day without slowing down the daily results build.
        if run("src/fetch_fixtures.py") != 0:
            print("警告：未来赛程下载失败，保留上一版 fixtures.json 继续构建")
        # UCL is best effort too: 90 match pages can be slow/flaky, but domestic
        # results should still publish on the last good ucl.json.
        if run("src/fetch_ucl.py") != 0:
            print("警告：UCL 下载失败，保留上一版 ucl.json 继续构建")
        if run("src/fetch_uel.py") != 0:
            print("警告：欧联下载失败，保留上一版 uel.json 继续构建")
        if run("src/fetch_uecl.py") != 0:
            print("警告：欧协联下载失败，保留上一版 uecl.json 继续构建")
        steps.append(("src/fetch_data.py",))
        steps.append(("src/fetch_pl_recent.py",))
    steps += [("src/build_data.py",), ("src/build_site.py",), ("src/build_static.py",)]

    for (script,) in steps:
        code = run(script)
        if code != 0:
            print(f"失败：{script} 返回 {code}；已发布的 dist/ 保持上一版不变")
            return 1

    after = read_manifest()
    if before.get("version") == after.get("version"):
        print(f"数据无变化（version={after.get('version')}），不触发前端刷新")
    else:
        print(f"已发布：{before.get('version') or '—'} -> {after.get('version')}  "
              f"asOf {before.get('asOf') or '—'} -> {after.get('asOf')}  "
              f"场次 {after.get('matchCount')}")
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--skip-fetch", action="store_true", help="跳过下载，只用 data/raw 现有 CSV")
    ap.add_argument("--full", action="store_true", help="同时刷新球员榜/阵容/伤停/中文名（失败不阻断构建）")
    ap.add_argument("--loop", type=int, default=0, help="重复执行间隔秒数（0 = 只跑一次）")
    args = ap.parse_args()

    if not args.loop:
        return once(args.skip_fetch, args.full)

    print(f"循环模式：每 {args.loop}s 执行一次，Ctrl+C 停止")
    while True:
        try:
            once(args.skip_fetch, args.full)
        except KeyboardInterrupt:
            return 0
        time.sleep(args.loop)


if __name__ == "__main__":
    raise SystemExit(main())
