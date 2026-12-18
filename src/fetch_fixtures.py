#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Fetch the next 10 days of fixtures for the five leagues and UEFA cups.

The schedule is shown as a rolling 7-day window in the web app. Data is cached
for three calendar days (Asia/Shanghai) so the daily build only refreshes this
file every third day. ESPN is used because it exposes the same public fixture
list for all eight competitions without a key.

Usage:
    python src/fetch_fixtures.py
"""
import datetime as dt
import json
import ssl
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw' / '2026-27'
OUT = RAW / 'fixtures.json'
DATA_JS = ROOT / 'src' / 'data.js'
CTX = ssl._create_unverified_context()
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
BJ = ZoneInfo('Asia/Shanghai')
REFRESH_DAYS = 3
DISPLAY_DAYS = 7
HORIZON_DAYS = 10

LEAGUES = [
    ('PL', '英超', 'eng.1'),
    ('PD', '西甲', 'esp.1'),
    ('SA', '意甲', 'ita.1'),
    ('BL1', '德甲', 'ger.1'),
    ('FL1', '法甲', 'fra.1'),
    ('UCL', '欧冠', 'uefa.champions'),
    ('UEL', '欧联', 'uefa.europa'),
    ('UECL', '欧协联', 'uefa.europa.conf'),
]

# ESPN abbreviations that differ from the domestic codes used by the site.
ESPN_ALIASES = {
    'PL': {'MNC': 'MCI', 'MAN': 'MUN'},
    'PD': {'MCF': 'MAL'},
    'SA': {'ROMA': 'ROM'},
    'BL1': {'FCU': 'UNB', 'MUN': 'FCB', 'DOR': 'BVB', 'M05': 'MAI', 'SCP': 'PAD'},
    'FL1': {
        'BRE': 'SB29', 'MNS': 'LEM', 'OLM': 'OM', 'REN': 'SRFC',
        'TOU': 'TFC', 'TRY': 'TRO', 'LILL': 'LIL', 'LYON': 'OL',
        'NICE': 'NIC', 'PAR': 'PFC', 'MON': 'ASM',
    },
}


def get_json(url, timeout=25):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as response:
                return json.loads(response.read())
        except Exception as exc:  # retry transient timeouts / 5xx
            last = exc
            time.sleep(1.0 + attempt * 1.5)
    raise last


def norm(text):
    raw = unicodedata.normalize('NFKD', text or '').encode('ascii', 'ignore').decode().lower()
    return ' '.join(''.join(ch if ch.isalnum() or ch == ' ' else ' ' for ch in raw).split())


def load_site_data():
    """Read the previous build to map ESPN team codes/names to Chinese names."""
    try:
        raw = DATA_JS.read_text(encoding='utf-8')
        payload = json.loads(raw[raw.index('=') + 1:].rstrip(';\n'))
        return payload
    except Exception:
        return {'leagues': []}


def team_resolver(site_data):
    by_league = {}
    league_meta = {}
    for league in site_data.get('leagues') or []:
        lid = league.get('id')
        league_meta[lid] = league
        teams = {}
        for team in league.get('teams') or []:
            entry = {
                'name': team.get('name') or team.get('en'),
                'en': team.get('en') or team.get('name'),
                'code': team.get('code') or '',
            }
            teams[entry['code']] = entry
            teams[norm(entry['en'])] = entry
            teams[norm(entry['name'])] = entry
        by_league[lid] = teams

    def resolve(lid, abbr, display_name):
        table = by_league.get(lid) or {}
        code = (abbr or '').upper()
        local_code = ESPN_ALIASES.get(lid, {}).get(code, code)
        hit = table.get(local_code) or table.get(norm(display_name))
        if hit:
            return hit
        return {'name': display_name, 'en': display_name, 'code': code}

    return resolve, league_meta


def event_kickoff(event):
    raw = event.get('date') or ''
    try:
        return dt.datetime.fromisoformat(raw.replace('Z', '+00:00'))
    except ValueError:
        return None


def fetch_day(league, date_text):
    url = f'https://site.web.api.espn.com/apis/site/v2/sports/soccer/{league}/scoreboard?dates={date_text}'
    try:
        data = get_json(url)
        return date_text, data.get('events') or [], None
    except Exception as exc:
        return date_text, [], f'{type(exc).__name__}: {exc}'


def main():
    now_utc = dt.datetime.now(dt.timezone.utc)
    now_bj = now_utc.astimezone(BJ)
    today_bj = now_bj.date()
    RAW.mkdir(parents=True, exist_ok=True)

    # Keep the file for three calendar days in Asia/Shanghai.
    if OUT.exists():
        try:
            old = json.loads(OUT.read_text(encoding='utf-8'))
            fetched = dt.date.fromisoformat(old.get('fetchedDate') or '')
            age = (today_bj - fetched).days
            if 0 <= age < REFRESH_DAYS and old.get('matches'):
                print(f'fixtures cache: {age} day(s) old, refresh every {REFRESH_DAYS} days; skip')
                return 0
        except Exception:
            pass

    site_data = load_site_data()
    resolve, league_meta = team_resolver(site_data)

    # Fetch a 10-day horizon so a rolling 7-day view still has a full week
    # after the cache gets older. ESPN's scoreboard API is per UTC date.
    first_day = now_utc.date() - dt.timedelta(days=1)
    last_day = today_bj + dt.timedelta(days=HORIZON_DAYS)
    tasks = []
    for lid, name, espn_code in LEAGUES:
        day = first_day
        while day <= last_day:
            tasks.append((lid, espn_code, day.strftime('%Y%m%d')))
            day += dt.timedelta(days=1)

    events = []
    errors = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        pending = {pool.submit(fetch_day, espn_code, date_text): (lid, date_text) for lid, espn_code, date_text in tasks}
        for future in as_completed(pending):
            lid, date_text = pending[future]
            day_text, day_events, error = future.result()
            if error:
                errors.append(f'{lid} {day_text}: {error}')
            for event in day_events:
                kickoff = event_kickoff(event)
                if not kickoff:
                    continue
                competition = (event.get('competitions') or [{}])[0]
                competitors = competition.get('competitors') or []
                teams = {c.get('homeAway'): c for c in competitors}
                home = teams.get('home') or {}
                away = teams.get('away') or {}
                if not home.get('team') or not away.get('team'):
                    continue
                state = ((event.get('status') or {}).get('type') or {}).get('state')
                if state == 'post':
                    continue
                if kickoff <= now_utc or kickoff > now_utc + dt.timedelta(days=HORIZON_DAYS):
                    continue
                events.append({
                    'id': str(event.get('id') or ''),
                    'league': lid,
                    'kickoff': kickoff,
                    'home': home['team'],
                    'away': away['team'],
                })

    # De-duplicate the same event returned by multiple date queries.
    unique = {}
    for item in events:
        key = item['id'] or (item['league'], item['kickoff'].isoformat(), item['home'].get('id'), item['away'].get('id'))
        unique[key] = item
    events = sorted(unique.values(), key=lambda e: (e['kickoff'], e['league'], e['home'].get('displayName', '')))

    matches = []
    counts = {}
    for lid, name, _ in LEAGUES:
        counts[lid] = 0
    for event in events:
        lid = event['league']
        league = league_meta.get(lid) or {}
        home = resolve(lid, event['home'].get('abbreviation'), event['home'].get('displayName') or '')
        away = resolve(lid, event['away'].get('abbreviation'), event['away'].get('displayName') or '')
        kickoff_bj = event['kickoff'].astimezone(BJ)
        matches.append({
            'id': event['id'],
            'league': lid,
            'leagueName': league.get('name') or next((n for l, n, _ in LEAGUES if l == lid), lid),
            'leagueColor': league.get('color') or '#a78bfa',
            'kickoff': event['kickoff'].replace(microsecond=0).isoformat().replace('+00:00', 'Z'),
            'date': kickoff_bj.date().isoformat(),
            'time': kickoff_bj.strftime('%H:%M'),
            'weekday': '周' + '一二三四五六日'[kickoff_bj.weekday()],
            'home': event['home'].get('displayName') or home['en'],
            'away': event['away'].get('displayName') or away['en'],
            'homeZh': home['name'],
            'awayZh': away['name'],
            'homeCode': home['code'],
            'awayCode': away['code'],
        })
        counts[lid] += 1

    payload = {
        'source': 'ESPN',
        'sourceUrl': 'https://www.espn.com/soccer/',
        'fetchedAt': now_utc.replace(microsecond=0).isoformat().replace('+00:00', 'Z'),
        'fetchedDate': today_bj.isoformat(),
        'refreshDays': REFRESH_DAYS,
        'nextRefresh': (today_bj + dt.timedelta(days=REFRESH_DAYS)).isoformat(),
        'displayDays': DISPLAY_DAYS,
        'horizonEnd': (today_bj + dt.timedelta(days=HORIZON_DAYS)).isoformat(),
        'matches': matches,
        'counts': counts,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'Wrote {OUT}: {len(matches)} future fixtures; counts={counts}')
    if errors:
        print('Warnings:', '; '.join(errors[:6]))
    return 0


if __name__ == '__main__':
    sys.exit(main())
