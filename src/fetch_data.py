"""Download the 2026/27 five-league results from football-data.co.uk.

The generated HTML has the data embedded, so this is only needed when you want
to refresh the source files. Usage:

    python src/fetch_data.py

Files land in data/raw/2026-27/{PL,PD,SA,BL1,FL1}.csv.
The source provides free CSV data for private use; do not use it commercially.
"""
import csv
import io
import os
import time
import urllib.request

BASE = 'https://www.football-data.co.uk/mmz4281/2627/'
FILES = {'PL': 'E0', 'PD': 'SP1', 'SA': 'I1', 'BL1': 'D1', 'FL1': 'F1'}
OUT_DIR = os.path.join('data', 'raw', '2026-27')


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (five-league-analyzer)'})
    last = None
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=60) as response:
                return response.read()
        except Exception as exc:  # retry transient network failures
            last = exc
            time.sleep(1.0 * (attempt + 1))
    raise last


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for code, div in FILES.items():
        raw = fetch(BASE + div + '.csv')
        rows = list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
        if not rows or 'FTHG' not in rows[0] or 'HxG' not in rows[0]:
            raise SystemExit(f'{code}: unexpected CSV schema or empty file')
        target = os.path.join(OUT_DIR, f'{code}.csv')
        with open(target, 'wb') as fh:
            fh.write(raw)
        print(f'{code}: {len(rows)} matches -> {target}')


if __name__ == '__main__':
    main()
