"""Split build: dist/ = index.html + data.js + manifest.json + live.js

Why: the default build inlines everything into one HTML file (great for offline
use, bad for updating), so every data refresh means shipping the whole 1 MB page
again. This build keeps the page shell small and puts the data in a separate,
cacheable file with a content hash, so a refresh only re-downloads data.js.

Usage:
    python src/build_site.py                # src/data.js -> dist/
    python src/build_site.py --data other.js --out dist2

The single-file artifact (五大联赛球队数据分析工具.html) is untouched.
"""
import argparse
import hashlib
import json
import re
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'src'

DATA_BLOCK = re.compile(r'<script>\s*/\*__DATA__\*/\s*</script>', re.S)


def load_payload(data_path):
    """data.js -> the JSON object assigned to window.FOOTBALL_DATA."""
    text = data_path.read_text(encoding='utf-8')
    start, end = text.index('{'), text.rindex('}')
    return text, json.loads(text[start:end + 1])


def version_of(payload):
    """Content hash: ignore build stamps so 'same data => same version'."""
    clone = json.loads(json.dumps(payload))
    meta = clone.setdefault('meta', {})
    for key in ('buildId', 'generatedAt', 'builtAt'):
        meta.pop(key, None)
    blob = json.dumps(clone, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(blob.encode('utf-8')).hexdigest()[:16]


def build(out_dir, data_path=None):
    data_path = Path(data_path or SRC / 'data.js').resolve()
    out_dir = Path(out_dir).resolve()
    data_text, payload = load_payload(data_path)
    version = version_of(payload)
    meta = payload.get('meta', {})

    template = (SRC / 'index.template.html').read_text(encoding='utf-8')
    page, replaced = DATA_BLOCK.subn(
        f'  <script data-data-version="{version}" src="data.js?v={version}"></script>\n'
        '  <script src="live.js" defer></script>',
        template,
        count=1,
    )
    if replaced != 1:
        raise SystemExit('template: /*__DATA__*/ block not found (structure changed?)')

    parts = {
        '/*__STYLES__*/': SRC / 'styles.css',
        '/*__UTIL__*/': SRC / 'util.js',
        '/*__ANALYTICS__*/': SRC / 'analytics.js',
        '/*__CHARTS__*/': SRC / 'charts.js',
        '/*__APP__*/': SRC / 'app.js',
    }
    for token, path in parts.items():
        content = path.read_text(encoding='utf-8')
        if '</script>' in content:
            raise SystemExit(f'unsafe </script> in {path.name}')
        page = page.replace(token, content)
    if '/*__' in page:
        raise SystemExit('unreplaced build token remains')

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / 'index.html').write_text(page, encoding='utf-8')
    (out_dir / 'data.js').write_text(data_text, encoding='utf-8')
    live_js = SRC / 'live.js'
    if live_js.exists():
        (out_dir / 'live.js').write_text(live_js.read_text(encoding='utf-8'), encoding='utf-8')

    manifest = {
        'version': version,
        'builtAt': datetime.now().astimezone().isoformat(timespec='seconds'),
        'asOf': meta.get('asOf', ''),
        'squadAsOf': meta.get('squadAsOf', ''),
        'matchCount': meta.get('matchCount', 0),
        'xgMatches': meta.get('xgMatches', 0),
        'playerCount': meta.get('playerCount', 0),
        'squadPlayerCount': meta.get('squadPlayerCount', 0),
        'injuryCount': meta.get('injuryCount', 0),
        'fixtureCount': meta.get('fixtureCount', 0),
        'fixturesFetchedDate': meta.get('fixturesFetchedDate', ''),
        'fixturesNextRefresh': meta.get('fixturesNextRefresh', ''),
        'bytes': len(data_text.encode('utf-8')),
    }
    (out_dir / 'manifest.json').write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8'
    )
    (out_dir / '.nojekyll').write_text('', encoding='utf-8')
    return manifest, out_dir


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=None, help='默认 src/data.js')
    ap.add_argument('--out', default=str(ROOT / 'dist'))
    args = ap.parse_args()
    manifest, out_dir = build(args.out, args.data)
    print(f"split build -> {out_dir}")
    for name in ('index.html', 'data.js', 'manifest.json', 'live.js'):
        path = out_dir / name
        if path.exists():
            print(f"  {name:14s} {path.stat().st_size / 1024:8.1f} KB")
    print(f"  version={manifest['version']}  asOf={manifest['asOf']}  matches={manifest['matchCount']}")


if __name__ == '__main__':
    main()
