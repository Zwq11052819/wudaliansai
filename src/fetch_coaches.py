"""Fetch 2026/27 head-coach data for every team from FotMob team pages.

The team overview page includes `coachHistory` (current-season W/D/L/PPG and
win%) plus the last lineup's coach (age/country). One request per unique
FotMob team id; 96 domestic + 36 UCL teams deduplicate to ~111 requests.

Usage:
    python src/fetch_coaches.py
"""
import json
import os
import re
import ssl
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw' / '2026-27'
SQUADS = RAW / 'squads.json'
UCL = RAW / 'ucl.json'
OUT = RAW / 'coaches.json'
CTX = ssl._create_unverified_context()
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
NEXT = re.compile(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.S)
SEASON = '2026/2027'


def get(url, timeout=60):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9'})
    last = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as response:
                return response.read().decode('utf-8', 'ignore')
        except Exception as exc:
            last = exc
            time.sleep(1.2 * (attempt + 1))
    raise last


def find(node, key):
    if isinstance(node, dict):
        if key in node:
            return node[key]
        for value in node.values():
            found = find(value, key)
            if found is not None:
                return found
    elif isinstance(node, list):
        for value in node:
            found = find(value, key)
            if found is not None:
                return found
    return None


def team_ids():
    ids = {}
    if SQUADS.exists():
        data = json.loads(SQUADS.read_text(encoding='utf-8'))
        for team in (data.get('teams') or {}).values():
            tid = team.get('fotmobId')
            if tid:
                ids[str(tid)] = team.get('name') or str(tid)
    if UCL.exists():
        data = json.loads(UCL.read_text(encoding='utf-8'))
        for row in data.get('table') or []:
            ids[str(row['id'])] = row.get('name') or str(row['id'])
    return ids


def fetch_coach(tid, name):
    html = get(f'https://www.fotmob.com/teams/{tid}')
    match = NEXT.search(html)
    if not match:
        return None
    props = json.loads(match.group(1)).get('props', {}).get('pageProps', {})
    history = find(props, 'coachHistory') or []
    lineup_coach = find(props, 'lastLineupStats') or {}
    line_coach = (lineup_coach.get('coach') if isinstance(lineup_coach, dict) else None) or {}
    current = [row for row in history if str(row.get('season', '')).replace('/', '') in ('20262027', '202627')]
    entry = (current or history or [{}])[-1]
    coach = {
        'id': entry.get('id') or line_coach.get('id'),
        'name': entry.get('name') or line_coach.get('name'),
        'age': line_coach.get('age'),
        'countryName': line_coach.get('countryName'),
        'countryCode': line_coach.get('countryCode'),
        'season': entry.get('season') or SEASON.replace('/', '/'),
        'won': entry.get('win'),
        'drawn': entry.get('draw'),
        'lost': entry.get('loss'),
        'ppg': entry.get('pointsPerGame'),
        'winPct': entry.get('winPercentage'),
        'team': name,
    }
    if not coach['name']:
        return None
    return coach


def main():
    ids = team_ids()
    existing = {}
    if OUT.exists():
        try:
            existing = json.loads(OUT.read_text(encoding='utf-8')).get('teams', {})
        except Exception:
            existing = {}
    todo = [(tid, name) for tid, name in ids.items() if tid not in existing]
    print(f'unique teams={len(ids)} cached={len(existing)} todo={len(todo)}')
    if todo:
        with ThreadPoolExecutor(max_workers=5) as pool:
            futures = {pool.submit(fetch_coach, tid, name): tid for tid, name in todo}
            done = 0
            for future in as_completed(futures):
                tid = futures[future]
                try:
                    coach = future.result()
                except Exception as exc:
                    print('failed', tid, type(exc).__name__, str(exc)[:80])
                    coach = None
                if coach:
                    existing[tid] = coach
                done += 1
                if done % 10 == 0:
                    OUT.write_text(json.dumps({'source': 'FotMob', 'sourceUrl': 'https://www.fotmob.com/',
                                               'asOf': date.today().isoformat(), 'teams': existing},
                                              ensure_ascii=False, indent=1), encoding='utf-8')
                    print(f'coaches {done}/{len(todo)}', flush=True)
    missing = [ids[tid] for tid in ids if tid not in existing]
    payload = {
        'source': 'FotMob',
        'sourceUrl': 'https://www.fotmob.com/',
        'asOf': date.today().isoformat(),
        'season': SEASON,
        'teams': existing,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'Wrote {OUT}: {len(existing)} coaches, missing={len(missing)}')
    if missing:
        print('missing:', ', '.join(missing[:20]))


if __name__ == '__main__':
    main()
