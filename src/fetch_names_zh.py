"""Translate player names to Chinese via MyMemory (batched, quota-aware).

Writes data/raw/2026-27/player_names_zh.json. The free anonymous endpoint has
a daily character limit; names not reached remain untranslated and the UI keeps
their original spelling. Run again another day to continue.
"""
import concurrent.futures as futures
import json
import os
import ssl
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SQUADS = os.path.join(ROOT, 'data', 'raw', '2026-27', 'squads.json')
PLAYERS = os.path.join(ROOT, 'data', 'raw', '2026-27', 'players.json')
OUT = os.path.join(ROOT, 'data', 'raw', '2026-27', 'player_names_zh.json')
CTX = ssl._create_unverified_context()
BATCH = 20
WORKERS = 1


def unique_names():
    squads = json.load(open(SQUADS, encoding='utf-8'))['teams']
    players = json.load(open(PLAYERS, encoding='utf-8'))['leagues']
    ordered = []
    seen = set()

    def add(name, priority):
        name = (name or '').strip()
        if name and name not in seen:
            seen.add(name)
            ordered.append((priority, name))

    for lg in players.values():
        for group in ('goals', 'assists'):
            for p in lg[group]:
                add(p.get('name'), 0)

    # Key players first: team top-3 market value or >= 30m.
    all_players = []
    for team in squads.values():
        for p in team.get('players', []):
            all_players.append((team, p))
    by_team = {}
    for team, p in all_players:
        by_team.setdefault(team.get('code'), []).append(p)
    key_names = set()
    for code, roster in by_team.items():
        for idx, p in enumerate(sorted(roster, key=lambda x: -(x.get('marketValue') or 0)), 1):
            if (p.get('marketValue') or 0) >= 30_000_000 or idx <= 3:
                key_names.add(p.get('name'))

    for team in squads.values():
        for p in team.get('injuries', []):
            add(p.get('name'), 1 if p.get('name') in key_names else 2)
    for team in squads.values():
        for p in team.get('players', []):
            if p.get('name') in key_names:
                add(p.get('name'), 3)
    for team in squads.values():
        for p in sorted(team.get('players', []), key=lambda x: -(x.get('marketValue') or 0)):
            add(p.get('name'), 4)
    ordered.sort(key=lambda x: x[0])
    return [name for _, name in ordered]


def translate_batch(names):
    text = '\n'.join(names)
    url = (
        'https://api.mymemory.translated.net/get?q='
        + urllib.parse.quote(text)
        + '&langpair=en|zh-CN'
    )
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=45, context=CTX) as response:
                data = json.loads(response.read())
            break
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and attempt < 2:
                time.sleep(10 + attempt * 10)
                continue
            raise
        except Exception:
            if attempt < 2:
                time.sleep(3)
                continue
            raise
    translated = (data.get('responseData') or {}).get('translatedText') or ''
    lines = [line.strip() for line in translated.split('\n')]
    if len(lines) != len(names):
        return {}, bool(data.get('quotaFinished'))
    result = {}
    for src, dst in zip(names, lines):
        if dst and dst != src:
            result[src] = {'zh': dst.replace("'", '·'), 'source': 'mymemory'}
    return result, bool(data.get('quotaFinished'))


def main():
    names = unique_names()
    existing = {}
    source = 'MyMemory'
    if os.path.exists(OUT):
        try:
            payload = json.load(open(OUT, encoding='utf-8'))
            existing = payload.get('names', {})
            source = payload.get('source') or source
        except Exception:
            existing = {}
    todo = [n for n in names if n not in existing]
    print(f'unique={len(names)} translated={len(existing)} todo={len(todo)}')

    def save():
        with open(OUT, 'w', encoding='utf-8') as fh:
            json.dump({'source': source, 'sourceUrl': 'https://mymemory.translated.net/', 'names': existing}, fh, ensure_ascii=False, indent=1)

    batches = [todo[i:i + BATCH] for i in range(0, len(todo), BATCH)]
    quota = False
    done_batches = 0
    failed = []
    with futures.ThreadPoolExecutor(max_workers=WORKERS) as pool:
        submitted = {pool.submit(translate_batch, chunk): chunk for chunk in batches}
        for future in futures.as_completed(submitted):
            chunk = submitted[future]
            try:
                result, hit_quota = future.result()
            except Exception as exc:
                print('batch failed', chunk[0], exc)
                failed.append(chunk)
                continue
            existing.update(result)
            done_batches += 1
            quota = quota or hit_quota
            if done_batches % 5 == 0:
                save()
                print(f'batches={done_batches}/{len(batches)} translated={len(existing)} quota={quota}', flush=True)
            if quota:
                for pending in submitted:
                    pending.cancel()
                break
            time.sleep(1.0)
    save()
    print(f'Wrote {OUT}: {len(existing)} translated of {len(names)}; failed batches {len(failed)}')
    print('untranslated', len([n for n in names if n not in existing]))


if __name__ == '__main__':
    main()
