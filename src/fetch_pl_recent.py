"""Supplement football-data.co.uk's lagging Premier League CSV with recent
FotMob results + xG. The source CSV is authoritative when it catches up; this
overlay only adds matches missing from the CSV (deduplicated in build_data.py).

Usage:
    python src/fetch_pl_recent.py
"""
import csv
import json
import re
import ssl
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw' / '2026-27'
CSV = RAW / 'PL.csv'
OUT = RAW / 'pl_recent.json'
URL = 'https://www.fotmob.com/leagues/47/overview/premier-league'
CTX = ssl._create_unverified_context()
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
NEXT = re.compile(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.S)

# FotMob display name -> football-data.co.uk club name
NAMES = {
    'Coventry City': 'Coventry',
    'Ipswich Town': 'Ipswich',
    'Hull City': 'Hull',
    'Nottingham Forest': "Nott'm Forest",
    'Manchester City': 'Man City',
    'Leeds United': 'Leeds',
    'AFC Bournemouth': 'Bournemouth',
    'Brighton & Hove Albion': 'Brighton',
    'Newcastle United': 'Newcastle',
    'Manchester United': 'Man United',
    'Tottenham Hotspur': 'Tottenham',
    'West Ham United': 'West Ham',
    'Wolverhampton Wanderers': 'Wolves',
    'Crystal Palace': 'Crystal Palace',
    'Aston Villa': 'Aston Villa',
    'Chelsea': 'Chelsea',
    'Liverpool': 'Liverpool',
    'Arsenal': 'Arsenal',
    'Brentford': 'Brentford',
    'Everton': 'Everton',
    'Fulham': 'Fulham',
    'Sunderland': 'Sunderland',
}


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


def props(url):
    match = NEXT.search(get(url))
    if not match:
        raise ValueError('__NEXT_DATA__ missing')
    return json.loads(match.group(1))['props']['pageProps']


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


def xg_for(match):
    try:
        page = props('https://www.fotmob.com' + match['pageUrl'].split('#')[0])
        stats = find(page.get('content', {}).get('stats') or {}, 'expected_goals')
        if stats and len(stats) >= 2:
            return round(float(stats[0]), 3), round(float(stats[1]), 3)
        shots = ((page.get('content', {}).get('shotmap') or {}).get('shots') or [])
        if shots:
            home_id = str(page['general']['homeTeam']['id'])
            away_id = str(page['general']['awayTeam']['id'])
            totals = {home_id: 0.0, away_id: 0.0}
            for shot in shots:
                tid = str(shot.get('teamId'))
                if tid in totals:
                    totals[tid] += float(shot.get('expectedGoals') or 0)
            return round(totals[home_id], 3), round(totals[away_id], 3)
    except Exception as exc:
        print('xG failed', match['home']['name'], match['away']['name'], type(exc).__name__)
    return None, None


def main():
    last_date = ''
    if CSV.exists():
        with open(CSV, encoding='utf-8-sig', newline='') as fh:
            for row in csv.DictReader(fh):
                try:
                    d = datetime.strptime(row['Date'], '%d/%m/%Y').date().isoformat()
                except Exception:
                    continue
                last_date = max(last_date, d)
    page = props(URL)
    finished = [m for m in page['fixtures']['allMatches'] if (m.get('status') or {}).get('finished')]
    recent = [m for m in finished if m['status']['utcTime'][:10] > last_date]
    print('CSV last date', last_date, 'recent FotMob matches', len(recent))
    matches = []
    for match in recent:
        home = match['home']['name']
        away = match['away']['name']
        if home not in NAMES or away not in NAMES:
            print('unmapped', home, away)
            continue
        score = (match['status'].get('scoreStr') or '').replace(' ', '')
        if '-' not in score:
            continue
        hg, ag = [int(x) for x in score.split('-', 1)]
        hxg, axg = xg_for(match)
        matches.append({
            'date': match['status']['utcTime'][:10],
            'home': NAMES[home],
            'away': NAMES[away],
            'hg': hg,
            'ag': ag,
            'hxg': hxg,
            'axg': axg,
        })
    payload = {
        'source': 'FotMob',
        'sourceUrl': URL,
        'note': 'Premier League matches newer than the football-data.co.uk CSV; deduped in build_data.',
        'baseLastDate': last_date,
        'asOf': max((m['date'] for m in matches), default=last_date),
        'matches': matches,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'Wrote {OUT}: {len(matches)} matches, xG missing={sum(1 for m in matches if m["hxg"] is None)}')
    for m in matches:
        print(m['date'], m['home'], m['hg'], '-', m['ag'], m['away'], m['hxg'], m['axg'])


if __name__ == '__main__':
    main()
