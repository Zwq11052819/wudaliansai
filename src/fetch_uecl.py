"""Fetch the 2026/27 UEFA Conference League league phase from FotMob.

The public league page has the 36-team table and all 144 fixtures. Per-match xG
is only on each match page, so finished matches are fetched (with a resumable
cache) and reduced to the small `uecl.json` consumed by build_data.py.

Usage:
    python src/fetch_ucl.py
"""
import json
import os
import re
import ssl
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw' / '2026-27'
OUT = RAW / 'uecl.json'
CACHE = RAW / 'uecl_xg_cache.json'
URL = 'https://www.fotmob.com/leagues/10216/overview/conference-league'
CTX = ssl._create_unverified_context()
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
NEXT = re.compile(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.S)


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


def page_props(url):
    match = NEXT.search(get(url))
    if not match:
        raise ValueError('__NEXT_DATA__ missing')
    return json.loads(match.group(1))['props']['pageProps']


def find_stat(node, wanted):
    if isinstance(node, dict):
        if node.get('key') == wanted and isinstance(node.get('stats'), list):
            return node['stats']
        for value in node.values():
            found = find_stat(value, wanted)
            if found is not None:
                return found
    elif isinstance(node, list):
        for value in node:
            found = find_stat(value, wanted)
            if found is not None:
                return found
    return None


def to_float(value):
    try:
        return round(float(value), 3)
    except (TypeError, ValueError):
        return None


def load_cache():
    try:
        return json.loads(CACHE.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}


def save_cache(cache):
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding='utf-8')


def match_xg(match):
    """Return (home_xg, away_xg, status) from a match page."""
    url = 'https://www.fotmob.com' + match['pageUrl'].split('#')[0]
    try:
        props = page_props(url)
        content = props.get('content') or {}
        stats = find_stat(content.get('stats') or {}, 'expected_goals')
        if stats and len(stats) >= 2:
            home, away = to_float(stats[0]), to_float(stats[1])
            if home is not None and away is not None:
                return home, away, 'stats'
        # Fallback: sum the shot map.
        shots = ((content.get('shotmap') or {}).get('shots') or [])
        if shots:
            home_id = str((props.get('general') or {}).get('homeTeam', {}).get('id'))
            away_id = str((props.get('general') or {}).get('awayTeam', {}).get('id'))
            totals = {home_id: 0.0, away_id: 0.0}
            for shot in shots:
                team = str(shot.get('teamId'))
                if team in totals:
                    totals[team] += float(shot.get('expectedGoals') or 0)
            return round(totals[home_id], 3), round(totals[away_id], 3), 'shotmap'
        return None, None, 'missing'
    except Exception as exc:
        return None, None, f'error:{type(exc).__name__}'


def main():
    os.makedirs(RAW, exist_ok=True)
    props = page_props(URL)
    table = props['table'][0]['data']['table']['all']
    fixtures = props['fixtures']['allMatches']
    finished = [m for m in fixtures if (m.get('status') or {}).get('finished')]
    print(f'teams={len(table)} fixtures={len(fixtures)} finished={len(finished)}')

    cache = load_cache()
    todo = [m for m in finished if m['id'] not in cache]
    print(f'cached xG={len(cache)} todo={len(todo)}')
    if todo:
        with ThreadPoolExecutor(max_workers=5) as pool:
            futures = {pool.submit(match_xg, m): m for m in todo}
            done = 0
            for future in as_completed(futures):
                match = futures[future]
                home, away, status = future.result()
                if home is not None and away is not None:
                    cache[match['id']] = {'hxg': home, 'axg': away, 'status': status}
                else:
                    print(f"xG missing {match['id']}: {status}")
                done += 1
                if done % 10 == 0:
                    save_cache(cache)
                    print(f'xG {done}/{len(todo)}', flush=True)
        save_cache(cache)

    matches = []
    for m in finished:
        status = m.get('status') or {}
        score = (status.get('scoreStr') or '').replace(' ', '')
        if '-' not in score:
            continue
        hg, ag = [int(x) for x in score.split('-', 1)]
        cached = cache.get(m['id']) or {}
        matches.append({
            'matchId': m['id'],
            'date': status['utcTime'][:10],
            'round': int(m.get('roundName') or m.get('round') or 0),
            'home': m['home']['name'],
            'away': m['away']['name'],
            'hg': hg,
            'ag': ag,
            'hxg': cached.get('hxg'),
            'axg': cached.get('axg'),
        })
    matches.sort(key=lambda x: (x['date'], x['home'], x['away']))

    teams = []
    for row in table:
        teams.append({
            'id': row['id'],
            'name': row['name'],
            'shortName': row.get('shortName') or row['name'],
            'tableRank': row.get('idx'),
            'played': row.get('played'),
            'wins': row.get('wins'),
            'draws': row.get('draws'),
            'losses': row.get('losses'),
            'gf': int((row.get('scoresStr') or '0-0').split('-')[0]),
            'ga': int((row.get('scoresStr') or '0-0').split('-')[1]),
            'pts': row.get('pts'),
        })

    missing = [m for m in matches if m['hxg'] is None or m['axg'] is None]
    payload = {
        'source': 'FotMob',
        'sourceUrl': URL,
        'season': '2026/27',
        'leagueId': 10216,
        'asOf': max((m['date'] for m in matches), default=''),
        'table': teams,
        'matches': matches,
        'matchCount': len(matches),
        'xgMissing': len(missing),
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'Wrote {OUT}: {len(teams)} teams, {len(matches)} matches, xG missing={len(missing)}')
    print('team names:', ', '.join(t['name'] for t in teams))


if __name__ == '__main__':
    main()
