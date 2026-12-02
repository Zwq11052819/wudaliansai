"""Translate coach names to Chinese via MyMemory (batched)."""
import json
import ssl
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COACHES = ROOT / 'data' / 'raw' / '2026-27' / 'coaches.json'
OUT = ROOT / 'data' / 'raw' / '2026-27' / 'coach_names_zh.json'
CTX = ssl._create_unverified_context()
BATCH = 20


def translate(names):
    text = '\n'.join(names)
    url = 'https://api.mymemory.translated.net/get?q=' + urllib.parse.quote(text) + '&langpair=en|zh-CN'
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=45, context=CTX) as response:
                data = json.loads(response.read())
            lines = [x.strip() for x in ((data.get('responseData') or {}).get('translatedText') or '').split('\n')]
            if len(lines) != len(names):
                return {}, bool(data.get('quotaFinished'))
            return {src: dst.replace("'", '·') for src, dst in zip(names, lines) if dst and dst != src}, bool(data.get('quotaFinished'))
        except Exception:
            if attempt < 2:
                time.sleep(3)
            else:
                raise
    return {}, False


def main():
    data = json.loads(COACHES.read_text(encoding='utf-8'))
    teams = data.get('teams') or {}
    names = sorted({c.get('name') for c in teams.values() if c.get('name')})
    existing = {}
    if OUT.exists():
        existing = json.loads(OUT.read_text(encoding='utf-8')).get('names', {})
    todo = [n for n in names if n not in existing]
    print(f'coaches={len(teams)} unique={len(names)} todo={len(todo)}')
    for start in range(0, len(todo), BATCH):
        chunk = todo[start:start + BATCH]
        try:
            result, quota = translate(chunk)
        except Exception as exc:
            print('batch failed', chunk[0], type(exc).__name__, str(exc)[:120])
            continue
        existing.update(result)
        print(f'{start + len(chunk)}/{len(todo)} +{len(result)}', flush=True)
        OUT.write_text(json.dumps({'source': 'MyMemory', 'names': existing}, ensure_ascii=False, indent=1), encoding='utf-8')
        if quota:
            print('quota reached')
            break
        time.sleep(0.4)
    missing = [n for n in names if n not in existing]
    print('translated', len(existing), 'missing', len(missing))
    if missing:
        print(missing)


if __name__ == '__main__':
    main()
