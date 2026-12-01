from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'src'

template = (SRC / 'index.template.html').read_text(encoding='utf-8')
parts = {
    '/*__STYLES__*/': (SRC / 'styles.css').read_text(encoding='utf-8'),
    '/*__DATA__*/': (SRC / 'data.js').read_text(encoding='utf-8'),
    '/*__UTIL__*/': (SRC / 'util.js').read_text(encoding='utf-8'),
    '/*__ANALYTICS__*/': (SRC / 'analytics.js').read_text(encoding='utf-8'),
    '/*__CHARTS__*/': (SRC / 'charts.js').read_text(encoding='utf-8'),
    '/*__APP__*/': (SRC / 'app.js').read_text(encoding='utf-8'),
}

out = template
for token, content in parts.items():
    if token not in out:
        raise SystemExit(f'Missing token: {token}')
    if '</script>' in content:
        raise SystemExit(f'Unsafe </script> sequence in: {token}')
    out = out.replace(token, content)

if '/*__' in out:
    raise SystemExit('Unreplaced build token remains')

target = ROOT / '五大联赛球队数据分析工具.html'
target.write_text(out, encoding='utf-8')
print(f'Wrote {target} ({target.stat().st_size / 1024:.1f} KB)')
