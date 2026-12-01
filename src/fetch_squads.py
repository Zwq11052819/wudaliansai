"""Fetch 2026/27 squads and injury/suspension notes from FotMob team pages.

Writes data/raw/2026-27/squads.json, keyed by the tool's team code. The fetcher
is resumable: existing teams in squads.json are skipped, so rerunning fills gaps.

FotMob is an unofficial public web source. Use the resulting snapshot for
private analysis; review FotMob's terms before redistributing it.

Usage: python src/fetch_squads.py
"""
import concurrent.futures as futures
import datetime as dt
import json
import os
import re
import ssl
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TEAM_FILE = os.path.join(ROOT, 'data', 'raw', '2026-27', 'fotmob_teams.json')
OUT = os.path.join(ROOT, 'data', 'raw', '2026-27', 'squads.json')
CTX = ssl._create_unverified_context()
GROUP_POS = {'keepers': 'GK', 'defenders': 'DF', 'midfielders': 'MF', 'attackers': 'FW'}
POS_ZH = {'GK': '门将', 'DF': '后卫', 'MF': '中场', 'FW': '前锋'}
MONTHS = {
    'january': 1, 'february': 2, 'march': 3, 'april': 4, 'may': 5, 'june': 6,
    'july': 7, 'august': 8, 'september': 9, 'october': 10, 'november': 11, 'december': 12,
}


def fetch(url):
    req = urllib.request.Request(
        url,
        headers={
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'text/html,*/*',
            'Accept-Language': 'en-US,en;q=0.9',
        },
    )
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=90, context=CTX) as response:
                return response.read().decode('utf-8', 'ignore')
        except Exception as exc:
            last = exc
            time.sleep(2.0 + attempt * 2)
    raise last


def parse_team(html, code, team_info):
    match = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not match:
        raise ValueError('NEXT_DATA not found')
    obj = json.loads(match.group(1))
    fallback = obj['props']['pageProps'].get('fallback') or {}
    if not fallback:
        raise ValueError('team fallback not found')
    data = next(iter(fallback.values()))
    groups = ((data.get('squad') or {}).get('squad') or [])
    players = []

    for group in groups:
        group_key = group.get('title') or ''
        if group_key == 'coach':
            continue
        position = GROUP_POS.get(group_key, '')
        for member in group.get('members', []):
            injury_obj = member.get('injury')
            injury_text = ''
            if isinstance(injury_obj, dict):
                injury_text = injury_obj.get('expectedReturn') or ''
            elif isinstance(injury_obj, str):
                injury_text = injury_obj
            suspension = member.get('suspension') or member.get('suspended')
            suspension_text = ''
            if isinstance(suspension, dict):
                suspension_text = suspension.get('reason') or suspension.get('description') or '停赛'
            elif suspension:
                suspension_text = str(suspension)

            status_text = injury_text or suspension_text
            is_suspension = bool(suspension_text) or 'suspend' in status_text.lower()
            players.append({
                'id': member.get('id'),
                'name': member.get('name') or '',
                'number': member.get('shirtNumber'),
                'position': position,
                'positionZh': POS_ZH.get(position, position),
                'age': member.get('age'),
                'nationality': member.get('cname') or member.get('ccode') or '',
                'marketValue': member.get('transferValue') or 0,
                'rating': member.get('rating'),
                'goals': member.get('goals'),
                'assists': member.get('assists'),
                'yellowCards': member.get('ycards'),
                'redCards': member.get('rcards'),
                'status': status_text,
                'statusZh': translate_status(status_text, is_suspension),
                'suspension': is_suspension,
            })

    players.sort(key=lambda p: ({'GK': 0, 'DF': 1, 'MF': 2, 'FW': 3}.get(p['position'], 4), p['number'] if p['number'] is not None else 999))
    injuries = [p for p in players if p['status']]
    return {
        'code': code,
        'fotmobId': team_info.get('id'),
        'name': team_info.get('name'),
        'players': players,
        'injuries': injuries,
        'playerCount': len(players),
    }


def translate_status(text, is_suspension=False):
    if not text:
        return ''
    lower = text.lower()
    if is_suspension or 'suspend' in lower:
        return '停赛'
    if 'doubt' in lower:
        return '出战存疑'
    if 'training' in lower:
        return '恢复训练'
    if 'out for season' in lower:
        return '赛季报销'
    if 'unknown' in lower:
        return '归期未定'
    if '1-2 weeks' in lower or '1–2 weeks' in lower:
        return '预计 1–2 周'
    if 'about a week' in lower:
        return '预计约 1 周'
    if 'a few weeks' in lower:
        return '预计数周'
    if 'a few days' in lower:
        return '预计数天'
    if 'out for' in lower:
        return f'预计 {text}'
    match = re.search(r'(early|mid|late)?\s*([A-Za-z]+)\s+(\d{4})', text)
    if match:
        period, month_name, year = match.groups()
        month = MONTHS.get(month_name.lower())
        if month:
            prefix = {'early': '上旬', 'mid': '中旬', 'late': '下旬'}.get((period or '').lower(), '')
            return f'预计 {year}年{month}月{prefix}复出'
    return f'预计 {text}'


def save_output(output):
    temp = OUT + '.tmp'
    with open(temp, 'w', encoding='utf-8') as fh:
        json.dump(output, fh, ensure_ascii=False, indent=1)
    os.replace(temp, OUT)


def main():
    teams = json.load(open(TEAM_FILE, encoding='utf-8'))
    flat = [(t['code'], t) for rows in teams.values() for t in rows]
    existing = {}
    if os.path.exists(OUT):
        try:
            existing = (json.load(open(OUT, encoding='utf-8')).get('teams') or {})
        except Exception:
            existing = {}
    todo = [(code, t) for code, t in flat if code not in existing]
    print(f'teams={len(flat)} cached={len(existing)} todo={len(todo)}')

    output = {
        'source': 'FotMob',
        'sourceUrl': 'https://www.fotmob.com/',
        'asOf': dt.date.today().isoformat(),
        'teams': existing,
    }
    lock = threading.Lock()

    def work(item):
        code, info = item
        url = f"https://www.fotmob.com/teams/{info['id']}/squad/{info['slug']}"
        html = fetch(url)
        return code, parse_team(html, code, info)

    with futures.ThreadPoolExecutor(max_workers=5) as pool:
        futures_map = {pool.submit(work, item): item for item in todo}
        done = 0
        for future in futures.as_completed(futures_map):
            code, info = futures_map[future]
            try:
                code, team = future.result()
                with lock:
                    output['teams'][code] = team
                    done += 1
                print(f'[{done}/{len(flat)}] {code} {info["name"]}: {team["playerCount"]} players, {len(team["injuries"])} injured')
            except Exception as exc:
                print(f'FAILED {code} {info["name"]}: {exc}')
            if done and done % 10 == 0:
                save_output(output)

    save_output(output)
    total_players = sum(t.get('playerCount', 0) for t in output['teams'].values())
    total_injuries = sum(len(t.get('injuries', [])) for t in output['teams'].values())
    print(f'Wrote {OUT}: {len(output["teams"])} teams, {total_players} players, {total_injuries} injury/suspension notes')


if __name__ == '__main__':
    main()
