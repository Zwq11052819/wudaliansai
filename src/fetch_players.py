"""Fetch 2026/27 player leaderboards (goals / assists) from ESPN's public web API.

Writes data/raw/2026-27/players.json, which build_data.py embeds into src/data.js.

The ESPN endpoint is an undocumented public web API. It is used here only to
build a private, offline analytics snapshot; review ESPN's terms before
redistributing the player data.

Usage: python src/fetch_players.py
"""
import datetime as dt
import json
import os
import re
import ssl
import time
import urllib.request

BASE = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/{league}/seasons/2026/types/1/leaders?limit=20'
LEAGUES = {'PL': 'eng.1', 'PD': 'esp.1', 'SA': 'ita.1', 'BL1': 'ger.1', 'FL1': 'fra.1'}
TOP_N = 10
OUT = os.path.join('data', 'raw', '2026-27', 'players.json')
CTX = ssl._create_unverified_context()


def get_json(url):
    url = url.replace('http://', 'https://')
    req = urllib.request.Request(
        url,
        headers={'User-Agent': 'Mozilla/5.0 (five-league-analyzer)', 'Accept': 'application/json'},
    )
    last = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=25, context=CTX) as response:
                return json.loads(response.read())
        except Exception as exc:  # retry transient TLS/network failures
            last = exc
            time.sleep(1.2 * (attempt + 1))
    raise last


def parse_int(pattern, text, default=0):
    match = re.search(pattern, text or '')
    return int(match.group(1)) if match else default


def player_record(leader, athlete, team):
    text = leader.get('displayValue') or leader.get('shortDisplayValue') or ''
    return {
        'id': str(athlete.get('id') or ''),
        'name': athlete.get('displayName') or athlete.get('fullName') or '',
        'team': team.get('shortDisplayName') or team.get('displayName') or team.get('name') or '',
        'teamFull': team.get('displayName') or team.get('name') or '',
        'abbr': team.get('abbreviation') or '',
        'apps': parse_int(r'Matches:\s*(\d+)', text),
        'value': int(round(float(leader.get('value') or 0))),
    }


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    output = {
        'source': 'ESPN',
        'sourceUrl': 'https://www.espn.com/soccer/',
        'asOf': dt.date.today().isoformat(),
        'leagues': {},
    }
    athlete_cache = {}
    team_cache = {}

    for code, league in LEAGUES.items():
        print(f'{code}: fetching leaders ...')
        payload = get_json(BASE.format(league=league))
        categories = {c.get('name'): c for c in payload.get('categories', [])}
        result = {'goals': [], 'assists': []}

        for key, category_name in (('goals', 'goalsLeaders'), ('assists', 'assistsLeaders')):
            category = categories.get(category_name)
            if not category:
                print(f'  {code} {key}: category missing')
                continue
            for leader in category.get('leaders', [])[:TOP_N]:
                athlete_ref = (leader.get('athlete') or {}).get('$ref') or ''
                team_ref = (leader.get('team') or {}).get('$ref') or ''
                athlete_id = athlete_ref.split('/athletes/')[-1].split('?')[0] if '/athletes/' in athlete_ref else ''
                team_id = team_ref.split('/teams/')[-1].split('?')[0] if '/teams/' in team_ref else ''

                try:
                    if athlete_id and athlete_id not in athlete_cache:
                        athlete_cache[athlete_id] = get_json(athlete_ref)
                        time.sleep(0.05)
                    if team_id and team_id not in team_cache:
                        team_cache[team_id] = get_json(team_ref)
                        time.sleep(0.05)
                except Exception as exc:
                    print(f'  {code} {key}: skip player {athlete_id}: {exc}')
                    continue

                athlete = athlete_cache.get(athlete_id)
                team = team_cache.get(team_id)
                if not athlete or not team:
                    continue
                result[key].append(player_record(leader, athlete, team))

        for key in ('goals', 'assists'):
            result[key].sort(key=lambda p: (-p['value'], p['apps'], p['name']))
        output['leagues'][code] = result
        print(f'  goals: {len(result["goals"])}, assists: {len(result["assists"])}')
        if result['goals']:
            print('  top scorer:', result['goals'][0]['name'], result['goals'][0]['value'])

    with open(OUT, 'w', encoding='utf-8') as fh:
        json.dump(output, fh, ensure_ascii=False, indent=1)
    print(f'Wrote {OUT} ({os.path.getsize(OUT)} bytes)')


if __name__ == '__main__':
    main()
