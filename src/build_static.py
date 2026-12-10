#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build crawlable static pages, JSON endpoints, sitemap, robots and llms.txt.

The interactive app is a client-side shell. This post-build step adds a static,
no-JavaScript layer under dist/ so search engines and AI crawlers can read the
same standings/results/squads without executing data.js:

    dist/index.html                 (noscript summary + SEO meta/JSON-LD)
    dist/leagues/{id}.html          (full standings + results + team links)
    dist/teams/{league}-{code}.html (team record, form, squad/injuries)
    dist/data/leagues.json
    dist/data/teams.json
    dist/data/{id}.json             (full league data)
    dist/robots.txt
    dist/sitemap.xml
    dist/llms.txt

Run after src/build_site.py:
    SITE_URL=https://user.github.io/repo/ python src/build_static.py
"""
import html
import json
import os
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'src'
DIST = ROOT / 'dist'
BASE = (os.environ.get('SITE_URL') or 'https://zwq11052819.github.io/wudaliansai/').rstrip('/') + '/'


def load_payload():
    text = (SRC / 'data.js').read_text(encoding='utf-8')
    start, end = text.index('{'), text.rindex('}')
    return json.loads(text[start:end + 1])


def esc(value):
    return html.escape(str(value if value is not None else ''), quote=True)


def fmt(value, digits=2):
    try:
        return f'{float(value):.{digits}f}'
    except (TypeError, ValueError):
        return '—'


def slug(text):
    return ''.join(ch.lower() if ch.isalnum() else '-' for ch in str(text)).strip('-')


def compute(league):
    teams = []
    for i, team in enumerate(league['teams']):
        teams.append({
            **team,
            'i': i, 'p': 0, 'w': 0, 'd': 0, 'l': 0,
            'gf': 0, 'ga': 0, 'pts': 0, 'xg': 0.0, 'xga': 0.0, 'xgn': 0,
            'home': {'p': 0, 'w': 0, 'd': 0, 'l': 0, 'gf': 0, 'ga': 0, 'pts': 0},
            'away': {'p': 0, 'w': 0, 'd': 0, 'l': 0, 'gf': 0, 'ga': 0, 'pts': 0},
            'matches': [],
        })
    played = []
    for match in league['matches']:
        date, hi, ai, hg, ag, hxg, axg = match
        if hg is None or ag is None:
            continue
        h, a = teams[hi], teams[ai]
        has_xg = hxg is not None and axg is not None
        played.append({'date': date, 'h': hi, 'a': ai, 'hg': hg, 'ag': ag, 'hxg': hxg, 'axg': axg})
        for team, goals_for, goals_against, xfor, xagainst in ((h, hg, ag, hxg, axg), (a, ag, hg, axg, hxg)):
            team['p'] += 1
            team['gf'] += goals_for
            team['ga'] += goals_against
            if has_xg:
                team['xg'] += xfor
                team['xga'] += xagainst
                team['xgn'] += 1
            if goals_for > goals_against:
                team['w'] += 1
                team['pts'] += 3
            elif goals_for == goals_against:
                team['d'] += 1
                team['pts'] += 1
            else:
                team['l'] += 1
        # home/away split
        hs, as_ = h['home'], a['away']
        hs['p'] += 1; as_['p'] += 1
        hs['gf'] += hg; hs['ga'] += ag
        as_['gf'] += ag; as_['ga'] += hg
        if hg > ag:
            hs['w'] += 1; as_['l'] += 1; hs['pts'] += 3
        elif hg < ag:
            as_['w'] += 1; hs['l'] += 1; as_['pts'] += 3
        else:
            hs['d'] += 1; as_['d'] += 1; hs['pts'] += 1; as_['pts'] += 1
        h['matches'].append({'date': date, 'opp': ai, 'venue': 'H', 'gf': hg, 'ga': ag, 'res': 'W' if hg > ag else 'D' if hg == ag else 'L', 'xg': hxg, 'xga': axg})
        a['matches'].append({'date': date, 'opp': hi, 'venue': 'A', 'gf': ag, 'ga': hg, 'res': 'W' if ag > hg else 'D' if ag == hg else 'L', 'xg': axg, 'xga': hxg})

    ranked = sorted(teams, key=lambda t: (-t['pts'], -(t['gf'] - t['ga']), -t['gf'], t['name']))
    for rank, team in enumerate(ranked, 1):
        team['rank'] = rank
        team['gd'] = team['gf'] - team['ga']
        team['xgpg'] = team['xg'] / team['xgn'] if team['xgn'] else 0
        team['xgapg'] = team['xga'] / team['xgn'] if team['xgn'] else 0
        team['ppg'] = team['pts'] / team['p'] if team['p'] else 0
        team['stats'] = {
            'xg': team['xg'], 'xga': team['xga'], 'xgpg': team['xgpg'], 'xgapg': team['xgapg'],
            'gd': team['gd'], 'ppg': team['ppg'],
            'homePts': team['home']['pts'], 'awayPts': team['away']['pts'],
            'cleanSheets': sum(1 for m in team['matches'] if m['ga'] == 0),
            'over25': sum(1 for m in team['matches'] if m['gf'] + m['ga'] > 2.5),
        }
        team['form'] = team['matches'][-5:]
    total_goals = sum(m['hg'] + m['ag'] for m in played)
    total_xg = sum((m['hxg'] or 0) + (m['axg'] or 0) for m in played if m['hxg'] is not None and m['axg'] is not None)
    xg_matches = sum(1 for m in played if m['hxg'] is not None and m['axg'] is not None)
    return {
        'teams': ranked,
        'played': played,
        'summary': {
            'matches': len(played), 'teams': len(teams), 'goals': total_goals,
            'avgGoals': total_goals / len(played) if played else 0,
            'xg': total_xg, 'avgXg': total_xg / xg_matches if xg_matches else 0,
            'xgMatches': xg_matches,
        },
    }


def page(title, description, canonical, body, jsonld=None, prefix=''):
    jsonld = jsonld or {}
    return f'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="index,follow">
<meta name="description" content="{esc(description)}">
<link rel="canonical" href="{esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="五大联赛 · 欧战 · 球队数据分析">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(description)}">
<meta property="og:url" content="{esc(canonical)}">
<meta name="twitter:card" content="summary">
<title>{esc(title)}</title>
<style>
:root{{color-scheme:dark;--bg:#060a12;--card:#0e1726;--line:#1e293b;--text:#e5edf8;--muted:#94a3b8;--lime:#b6f04a;--gold:#fbbf24}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--text);font:14px/1.65 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}}
.wrap{{max-width:1080px;margin:0 auto;padding:26px 18px 60px}}a{{color:var(--lime);text-decoration:none}}a:hover{{text-decoration:underline}}
header.top{{border-bottom:1px solid var(--line);padding:14px 0;margin-bottom:28px}}header.top a{{color:var(--text);font-weight:700}}
h1{{font-size:30px;line-height:1.25;margin:0 0 8px}}h2{{font-size:19px;margin:28px 0 10px}}h3{{font-size:15px}}
.lead{{color:var(--muted);margin:0 0 20px}}.meta{{color:var(--muted);font-size:12px}}
.cards{{display:flex;gap:10px;flex-wrap:wrap;margin:18px 0}}.chip{{border:1px solid var(--line);border-radius:999px;padding:5px 10px;color:var(--muted);font-size:12px}}
table{{width:100%;border-collapse:collapse;font-size:12px;margin:8px 0 18px}}th,td{{padding:7px 8px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}}th:first-child,td:first-child,th:nth-child(2),td:nth-child(2){{text-align:left}}th{{color:var(--muted);font-weight:600}}tbody tr:hover{{background:#111d2e}}
.zone{{display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:5px;background:var(--muted)}}.zone.ucl{{background:var(--lime)}}.zone.euro{{background:#38bdf8}}.zone.rel{{background:#fb7185}}
.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}}.box{{border:1px solid var(--line);background:var(--card);border-radius:12px;padding:14px}}.box b{{display:block;font-size:21px;color:var(--lime)}}
.match{{display:grid;grid-template-columns:80px 1fr auto;gap:8px;border-bottom:1px solid var(--line);padding:7px 0;font-size:12px}}.match span:first-child{{color:var(--muted)}}.score{{font-variant-numeric:tabular-nums;font-weight:700}}
.squad{{font-size:12px}}.squad td{{white-space:normal}}.injury{{color:#fbbf24}}
footer{{border-top:1px solid var(--line);margin-top:36px;padding-top:16px;color:var(--muted);font-size:11px}}
</style>
<script type="application/ld+json">{json.dumps(jsonld, ensure_ascii=False)}</script>
</head>
<body>
<div class="wrap">
<header class="top"><a href="{prefix}index.html">五大联赛 · 欧战 · 球队数据分析</a> <span class="meta">2026/27</span></header>
{body}
<footer>数据：football-data.co.uk（五大联赛）、FotMob（欧冠/欧联/欧协联/阵容/伤停）。生成于 {datetime.now().strftime('%Y-%m-%d')}。交互版：<a href="{prefix}index.html">{esc(BASE)}</a></footer>
</div>
</body>
</html>
'''


def league_page(league, data):
    lid = league['id'].lower()
    teams = data['teams']
    summary = data['summary']
    rows = []
    for team in teams:
        rows.append(f'''<tr>
<td>{team['rank']}</td>
<td><span class="zone {team.get('tier', 'mid')}"></span><a href="../teams/{lid}-{slug(team['code'])}.html">{esc(team['name'])}</a></td>
<td>{team['p']}</td><td>{team['w']}</td><td>{team['d']}</td><td>{team['l']}</td>
<td>{team['gf']}</td><td>{team['ga']}</td><td>{team['gd']:+d}</td><td><b>{team['pts']}</b></td>
<td>{fmt(team['xgpg'])}</td><td>{fmt(team['xgapg'])}</td></tr>''')
    # Assign the same tier classes as the interactive zones.
    for team in teams:
        zone = next((z for z in league.get('zones', []) if z['from'] <= team['rank'] <= z['to']), None)
        team['tier'] = zone['tier'] if zone else 'mid'
    rows = []
    for team in teams:
        rows.append(f'''<tr>
<td>{team['rank']}</td>
<td><span class="zone {team['tier']}"></span><a href="../teams/{lid}-{slug(team['code'])}.html">{esc(team['name'])}</a></td>
<td>{team['p']}</td><td>{team['w']}</td><td>{team['d']}</td><td>{team['l']}</td>
<td>{team['gf']}</td><td>{team['ga']}</td><td>{team['gd']:+d}</td><td><b>{team['pts']}</b></td>
<td>{fmt(team['xgpg'])}</td><td>{fmt(team['xgapg'])}</td></tr>''')

    latest = sorted(data['played'], key=lambda m: (m['date'], m['h'], m['a']), reverse=True)[:30]
    match_rows = []
    for m in latest:
        home, away = teams[m['h']], teams[m['a']]
        xg = f" xG {fmt(m['hxg'], 2)}–{fmt(m['axg'], 2)}" if m['hxg'] is not None and m['axg'] is not None else ''
        match_rows.append(f'''<div class="match"><span>{esc(m['date'])}</span><span><a href="../teams/{lid}-{slug(home['code'])}.html">{esc(home['name'])}</a> vs <a href="../teams/{lid}-{slug(away['code'])}.html">{esc(away['name'])}</a></span><span class="score">{m['hg']}–{m['ag']}{esc(xg)}</span></div>''')

    team_links = ' · '.join(f'<a href="../teams/{lid}-{slug(t["code"])}.html">{esc(t["name"])}</a>' for t in teams)
    zone_text = ' · '.join(f"{z['short']}: {z['label']}" for z in league.get('zones', []))
    canonical = f'{BASE}leagues/{lid}.html'
    description = f"2026/27 {league['name']}积分榜、赛果与 xG，截至 {DATA['meta']['asOf']}；{summary['teams']} 队、{summary['matches']} 场。"
    body = f'''<h1>{esc(league['name'])} 2026/27 积分榜与赛果</h1>
<p class="lead">{esc(league['nameEn'])} · {esc(league['country'])} · 数据截至 {esc(DATA['meta']['asOf'])}。{esc(zone_text)}</p>
<div class="cards">
<span class="chip">{summary['teams']} 支球队</span><span class="chip">{summary['matches']} 场比赛</span>
<span class="chip">场均进球 {fmt(summary['avgGoals'])}</span><span class="chip">场均 xG {fmt(summary['avgXg'])}</span>
<span class="chip">xG 覆盖 {summary['xgMatches']}/{summary['matches']}</span>
</div>
<h2>积分榜</h2>
<table><thead><tr><th>排名</th><th>球队</th><th>场</th><th>胜</th><th>平</th><th>负</th><th>进</th><th>失</th><th>净胜</th><th>积分</th><th>场均 xG</th><th>场均 xGA</th></tr></thead>
<tbody>{''.join(rows)}</tbody></table>
<h2>近期赛果</h2>
{''.join(match_rows) if match_rows else '<p>暂无赛果。</p>'}
<h2>球队索引</h2>
<p>{team_links}</p>
<p class="meta">原始数据：<a href="../data/{lid}.json">data/{lid}.json</a> · 静态页面可被搜索引擎和 AI 抓取。</p>'''
    jsonld = {
        '@context': 'https://schema.org', '@type': 'SportsOrganization',
        'name': f"{league['name']} 2026/27", 'url': canonical, 'sport': 'Soccer',
    }
    return page(f"{league['name']} 2026/27 积分榜 · 赛果 · xG", description, canonical, body, jsonld, prefix='../')


def team_page(league, team, data):
    lid = league['id'].lower()
    tslug = f'{lid}-{slug(team["code"])}'
    canonical = f'{BASE}teams/{tslug}.html'
    rank = team['rank']
    matches = sorted(team['matches'], key=lambda m: m['date'], reverse=True)[:12]
    match_rows = []
    for m in matches:
        opp = data['teams'][m['opp']]
        home_away = '主' if m['venue'] == 'H' else '客'
        xg = f" · xG {fmt(m['xg'], 2)}–{fmt(m['xga'], 2)}" if m['xg'] is not None and m['xga'] is not None else ''
        match_rows.append(f'<div class="match"><span>{esc(m["date"])}</span><span>{home_away} vs <a href="../teams/{lid}-{slug(opp["code"])}.html">{esc(opp["name"])}</a></span><span class="score">{m["gf"]}–{m["ga"]}{esc(xg)}</span></div>')
    squad_html = ''
    squad = team.get('squad') or {}
    players = squad.get('players') or []
    impact = squad.get('injuryImpact')
    impact_html = ''
    if impact:
        impact_html = f'''<h2>伤停影响</h2>
<div class="box"><b>{esc(impact.get('label'))} · 缺阵身价 {fmt(impact.get('pct'), 1)}%</b><p>关键球员 {impact.get('keyCount', 0)} 人 · 伤停 {impact.get('count', 0)} 人</p><p>按伤停球员身价加权，占阵容总身价比例；含全部伤停，仅作分析参考。</p></div>'''
    if players:
        injury_rows = []
        for p in squad.get('injuries') or []:
            injury_rows.append(f'<tr><td>{esc(p.get("nameZh") or p.get("name"))}</td><td>{esc(p.get("positionZh"))}</td><td>{esc(p.get("statusZh") or p.get("status"))}</td></tr>')
        player_rows = []
        for p in sorted(players, key=lambda p: (p.get('position') or '', p.get('number') or 99))[:40]:
            player_rows.append(f'<tr><td>{esc(p.get("nameZh") or p.get("name"))}</td><td>{esc(p.get("positionZh"))}</td><td>{esc(p.get("number") or "—")}</td><td>{esc(p.get("age") or "—")}</td><td>{esc(p.get("nationality"))}</td></tr>')
        squad_html = f'''{impact_html}<h2>伤停</h2>
<table class="squad"><thead><tr><th>球员</th><th>位置</th><th>状态</th></tr></thead><tbody>{''.join(injury_rows) or '<tr><td colspan="3">暂无伤停记录</td></tr>'}</tbody></table>
<h2>阵容</h2>
<table class="squad"><thead><tr><th>球员</th><th>位置</th><th>号码</th><th>年龄</th><th>国籍</th></tr></thead><tbody>{''.join(player_rows)}</tbody></table>'''
    else:
        squad_html = '<p class="meta">该队暂未接入阵容/伤停数据。</p>'
    coach = team.get('coach') or {}
    if coach.get('name'):
        coach_meta = ' · '.join(x for x in (coach.get('name') if coach.get('nameZh') else '', coach.get('countryName'), f"{coach.get('age')} 岁" if coach.get('age') else '') if x)
        coach_record = ''
        if coach.get('won') is not None:
            coach_record = f"{coach.get('season') or '2026/27'}：{coach['won']} 胜 {coach.get('drawn')} 平 {coach.get('lost')} 负，{fmt(coach.get('ppg'))} 分/场，胜率 {fmt((coach.get('winPct') or 0) * 100, 1)}%"
        coach_html = f'''<h2>主教练</h2>
<div class="box"><b>{esc(coach.get('nameZh') or coach['name'])}</b><p>{esc(coach_meta or '—')}</p><p>{esc(coach_record or '本赛季暂无执教记录')}</p></div>'''
    else:
        coach_html = ''
    description = f"{team['name']} 2026/27 {league['name']}战绩：第 {rank} 名，{team['pts']} 分，{team['gf']} 进 {team['ga']} 失，xG {fmt(team['xg'])}。"
    body = f'''<h1>{esc(team['name'])} · 2026/27 {esc(league['name'])}</h1>
<p class="lead"><a href="../leagues/{lid}.html">← 返回 {esc(league['name'])}积分榜</a> · {esc(league['nameEn'])}</p>
<div class="cards"><span class="chip">排名 #{rank}</span><span class="chip">{team['pts']} 分</span><span class="chip">场均积分 {fmt(team['ppg'])}</span><span class="chip">净胜球 {team['gd']:+d}</span><span class="chip">xG {fmt(team['xg'])}</span><span class="chip">xGA {fmt(team['xga'])}</span></div>
{coach_html}
<h2>赛季数据</h2>
<table><tbody>
<tr><th>场次</th><td>{team['p']}</td><th>胜/平/负</th><td>{team['w']}/{team['d']}/{team['l']}</td></tr>
<tr><th>进球/失球</th><td>{team['gf']}/{team['ga']}</td><th>场均 xG / xGA</th><td>{fmt(team['xgpg'])} / {fmt(team['xgapg'])}</td></tr>
<tr><th>主场积分</th><td>{team['home']['pts']}</td><th>客场积分</th><td>{team['away']['pts']}</td></tr>
<tr><th>零封场次</th><td>{team['stats']['cleanSheets']}</td><th>大 2.5 球场次</th><td>{team['stats']['over25']}</td></tr>
</tbody></table>
<h2>近期比赛</h2>
{''.join(match_rows) if match_rows else '<p>暂无比赛。</p>'}
{squad_html}'''
    jsonld = {
        '@context': 'https://schema.org', '@type': 'SportsTeam',
        'name': team['name'], 'sport': 'Soccer', 'url': canonical,
        'memberOf': {'@type': 'SportsOrganization', 'name': f"{league['name']} 2026/27"},
    }
    if coach.get('name'):
        jsonld['coach'] = {
            '@type': 'Person',
            'name': coach.get('nameZh') or coach['name'],
            'alternateName': coach['name'],
        }
    return page(f"{team['name']} 2026/27 战绩 · {league['name']}", description, canonical, body, jsonld, prefix='../')


def inject_index(payload, league_summaries):
    index = DIST / 'index.html'
    html_text = index.read_text(encoding='utf-8')
    canonical = BASE
    meta = payload['meta']
    links = []
    for item in league_summaries:
        links.append(f'<li><a href="{item["url"]}">{esc(item["name"])}</a> · 领头羊 {esc(item["leader"])} · {item["matches"]} 场</li>')
    summary = f'''<section class="crawl-index">
<h1>五大联赛 + 欧冠 + 欧联 + 欧协联 2026/27 数据</h1>
<p>共 {meta['teamCount']} 支球队、{meta['matchCount']} 场比赛，数据截至 {esc(meta['asOf'])}。以下为静态页面索引，无需 JavaScript 即可阅读。</p>
<ul>{''.join(links)}</ul>
<p><a href="data/leagues.json">leagues.json</a> · <a href="data/teams.json">teams.json</a> · <a href="llms.txt">llms.txt</a></p>
</section>'''
    if '<noscript>' in html_text:
        html_text = html_text.replace('</noscript>', summary + '</noscript>', 1)
    else:
        html_text = html_text.replace('<body>', '<body>\n<noscript>' + summary + '</noscript>', 1)
    dataset = {
        '@context': 'https://schema.org',
        '@type': 'Dataset',
        'name': '五大联赛 + 欧冠 + 欧联 + 欧协联 2026/27 球队数据',
        'description': '2026/27 英超、西甲、意甲、德甲、法甲、欧冠、欧联与欧协联联赛阶段赛果、xG、积分榜、阵容与伤停。',
        'url': canonical,
        'temporalCoverage': '2026-08/2027-05',
        'creator': {'@type': 'Organization', 'name': 'Football Analytics'},
        'distribution': [
            {'@type': 'DataDownload', 'encodingFormat': 'text/html', 'contentUrl': canonical},
            {'@type': 'DataDownload', 'encodingFormat': 'application/json', 'contentUrl': canonical + 'data/leagues.json'},
        ],
    }
    extra = f'''<meta name="robots" content="index,follow">
<link rel="canonical" href="{esc(canonical)}">
<link rel="alternate" type="application/json" href="data/leagues.json">
<meta property="og:type" content="website">
<meta property="og:site_name" content="五大联赛 · 欧战 · 球队数据分析">
<meta property="og:title" content="{esc(meta['title'])}">
<meta property="og:description" content="2026/27 五大联赛、欧冠、欧联与欧协联积分榜、赛果、xG、伤停与胜平负预测。">
<meta property="og:url" content="{esc(canonical)}">
<meta name="twitter:card" content="summary">
<script type="application/ld+json">{json.dumps(dataset, ensure_ascii=False)}</script>'''
    if '<link rel="canonical"' not in html_text:
        html_text = html_text.replace('</head>', extra + '\n</head>', 1)
    index.write_text(html_text, encoding='utf-8')


def main():
    payload = load_payload()
    meta = payload['meta']
    DIST.mkdir(parents=True, exist_ok=True)
    (DIST / 'leagues').mkdir(exist_ok=True)
    (DIST / 'teams').mkdir(exist_ok=True)
    (DIST / 'data').mkdir(exist_ok=True)

    league_summaries = []
    team_summaries = []
    urls = [BASE]
    for league in payload['leagues']:
        lid = league['id'].lower()
        data = compute(league)
        league_summaries.append({
            'id': league['id'], 'name': league['name'], 'nameEn': league['nameEn'],
            'country': league['country'], 'teams': len(data['teams']), 'matches': data['summary']['matches'],
            'leader': data['teams'][0]['name'], 'leaderPoints': data['teams'][0]['pts'],
            'asOf': meta['asOf'], 'url': f'leagues/{lid}.html', 'dataUrl': f'data/{lid}.json',
        })
        (DIST / 'leagues' / f'{lid}.html').write_text(league_page(league, data), encoding='utf-8')
        (DIST / 'data' / f'{lid}.json').write_text(
            json.dumps({'meta': meta, 'league': {**league, 'teams': data['teams'], 'matches': data['played']}},
                       ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        urls.append(f'{BASE}leagues/{lid}.html')
        for team in data['teams']:
            tslug = f'{lid}-{slug(team["code"])}'
            (DIST / 'teams' / f'{tslug}.html').write_text(team_page(league, team, data), encoding='utf-8')
            team_summaries.append({
                'league': league['name'], 'leagueId': league['id'], 'name': team['name'],
                'code': team['code'], 'rank': team['rank'], 'pts': team['pts'],
                'coach': (team.get('coach') or {}).get('nameZh') or (team.get('coach') or {}).get('name', ''),
                'coachEn': (team.get('coach') or {}).get('name', ''),
                'injuryImpact': (team.get('squad') or {}).get('injuryImpact') or None,
                'url': f'teams/{tslug}.html',
            })
            urls.append(f'{BASE}teams/{tslug}.html')
        print(f'{league["id"]}: {len(data["teams"])} team pages, {data["summary"]["matches"]} matches')

    (DIST / 'data' / 'leagues.json').write_text(json.dumps({
        'meta': {k: meta.get(k, '') for k in ('season', 'asOf', 'teamCount', 'matchCount', 'xgMatches', 'squadAsOf')},
        'leagues': league_summaries,
    }, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (DIST / 'data' / 'teams.json').write_text(json.dumps({'teams': team_summaries}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

    # The central static index is intentionally visible to crawlers even if JS is off.
    inject_index(payload, league_summaries)

    sitemap = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for url in urls:
        sitemap.append(f'<url><loc>{esc(url)}</loc><lastmod>{esc(meta["asOf"])}</lastmod></url>')
    sitemap.append('</urlset>')
    (DIST / 'sitemap.xml').write_text('\n'.join(sitemap), encoding='utf-8')
    (DIST / 'robots.txt').write_text(f'User-agent: *\nAllow: /\nSitemap: {BASE}sitemap.xml\n', encoding='utf-8')

    llms = [f'# 五大联赛 + 欧冠 + 欧联 + 欧协联 2026/27 球队数据分析', '', f'> 共 {meta["teamCount"]} 支球队、{meta["matchCount"]} 场比赛，数据截至 {meta["asOf"]}。', '', '## 静态联赛页', '']
    for item in league_summaries:
        llms.append(f'- [{item["name"]} 积分榜]({BASE}{item["url"]})：{item["leader"]} 领跑，{item["matches"]} 场。')
    llms += ['', '## 数据接口', '', f'- [联赛摘要]({BASE}data/leagues.json)', f'- [球队索引]({BASE}data/teams.json)', '', '## 页面', '', f'- [交互版]({BASE})']
    (DIST / 'llms.txt').write_text('\n'.join(llms) + '\n', encoding='utf-8')
    print(f'crawler assets: {len(urls)} URLs, {len(team_summaries)} teams')


DATA = {}
if __name__ == '__main__':
    DATA = load_payload()
    main()
