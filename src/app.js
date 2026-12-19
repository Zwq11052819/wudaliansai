/* Application shell: state, rendering and interactions. */
(function () {
  'use strict';

  const U = window.U;
  const DATA = window.FOOTBALL_DATA;
  const A = window.Analytics;
  const C = window.Charts;

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)'];
  const MAX_COMPARE = 4;

  const state = {
    leagueId: DATA.leagues[0].id,
    tab: 'overview',
    sortKey: 'pts',
    sortDir: 'desc',
    query: '',
    barMode: 'attack',
    scatterMetric: 'goals',
    compareByLeague: {},
    predictByLeague: {},
    month: 'latest',
    matchTeam: 'all',
    fixtureLeague: 'all',
    theme: 'dark',
  };

  const cache = new Map();
  const fixturePredCache = new Map();
  let lastFocused = null;
  let toastTimer = null;

  function getAnalysis(id) {
    const key = id || state.leagueId;
    if (!cache.has(key)) {
      const league = DATA.leagues.find((l) => l.id === key);
      cache.set(key, A.analyzeLeague(league));
    }
    return cache.get(key);
  }

  function ensureCompare(analysis) {
    let arr = state.compareByLeague[analysis.league.id];
    if (!Array.isArray(arr)) {
      arr = analysis.teams.slice(0, 3).map((t) => t.i);
      state.compareByLeague[analysis.league.id] = arr;
    }
    arr = arr.filter((i) => Number.isInteger(i) && analysis.byIndex[i]);
    if (arr.length > MAX_COMPARE) arr = arr.slice(0, MAX_COMPARE);
    state.compareByLeague[analysis.league.id] = arr;
    return arr;
  }

  function formBadges(form, last5, byIndex) {
    return form.map((res, i) => {
      const m = last5[i];
      const opp = m ? byIndex[m.opp] : null;
      const title = m && opp
        ? `${opp.name}（${m.venue === 'H' ? '主' : '客'}）${m.gf}-${m.ga}`
        : res;
      return `<span class="fx fx-${res.toLowerCase()}" title="${U.esc(title)}">${res}</span>`;
    }).join('');
  }

  function sortArrow(key) {
    if (state.sortKey !== key) return '<span class="sort-ind">↕</span>';
    return `<span class="sort-ind active">${state.sortDir === 'asc' ? '↑' : '↓'}</span>`;
  }

  /* ---------------------------------------------------------------- theme */

  function setTheme(theme, persist) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = state.theme;
    const btn = $('#themeBtn');
    if (btn) {
      btn.innerHTML = state.theme === 'dark'
        ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
        : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>';
      btn.setAttribute('aria-label', state.theme === 'dark' ? '切换为浅色主题' : '切换为深色主题');
      btn.title = btn.getAttribute('aria-label');
    }
    if (persist) {
      try { localStorage.setItem('five-league-theme', state.theme); } catch (e) { /* ignore */ }
    }
  }

  /* ------------------------------------------------------------- top chrome */

  function renderLeagueTabs() {
    const wrap = $('#leagueTabs');
    wrap.innerHTML = DATA.leagues.map((lg) => `
      <button type="button" class="league-tab ${lg.id === state.leagueId ? 'active' : ''}" data-league="${lg.id}"
        style="--c:${lg.color}" aria-pressed="${lg.id === state.leagueId}">
        <span class="league-dot"></span><span>${U.esc(lg.name)}</span>
      </button>`).join('');
  }

  function renderLeagueHeader(analysis) {
    const lg = analysis.league;
    const s = analysis.summary;
    const meta = DATA.meta;
    $('#leagueName').textContent = lg.name;
    $('#leagueSub').textContent = `${lg.nameEn} · ${lg.country}`;
    $('#leagueDot').style.background = lg.color;
    $('#seasonChip').textContent = `${meta.season} · ${meta.status}`;
    const asOf = lg.format === 'ucl' ? (lg.tableAsOf || meta.uclAsOf || meta.asOf) : meta.asOf;
    $('#leagueMeta').innerHTML = `
      <span class="meta-chip"><b>${s.teamCount}</b> 支球队</span>
      <span class="meta-chip"><b>${s.matchCount}</b> 场比赛</span>
      <span class="meta-chip"><b>${U.fmt(s.avgGoals, 2)}</b> 场均进球</span>
      <span class="meta-chip"><b>${U.fmt(s.avgXg, 2)}</b> 场均 xG</span>
      ${meta.complete
        ? '<span class="meta-chip ok"><i class="live-dot"></i>赛季完赛</span>'
        : `<span class="meta-chip ok"><i class="live-dot"></i>截至 ${U.dateShort(asOf)}</span>`}`;
    const seasonEl = $('#footSeason');
    const statusEl = $('#footStatus');
    const asOfEl = $('#footAsOf');
    if (seasonEl) seasonEl.textContent = meta.season;
    if (statusEl) statusEl.textContent = meta.status;
    if (asOfEl) asOfEl.textContent = meta.asOf;
    document.documentElement.style.setProperty('--league', lg.color);
    document.title = `${lg.name} · 五大联赛 + 欧冠 + 欧联 + 欧协联球队数据分析`;
  }

  function renderKpis(analysis) {
    const s = analysis.summary;
    const champ = s.champion;
    const complete = DATA.meta.complete;
    const cards = [
      {
        cls: 'kpi-champion',
        label: complete ? (analysis.league.format === 'ucl' ? '欧冠冠军' : '联赛冠军') : (analysis.league.format === 'ucl' ? '联赛阶段领跑' : '联赛领头羊'),
        value: champ.name,
        sub: `${champ.pts} 分 · ${champ.w} 胜 ${champ.d} 平 ${champ.l} 负`,
        mark: '01',
      },
      {
        label: '场均进球',
        value: U.fmt(s.avgGoals, 2),
        sub: `共 ${s.goals} 球 / ${s.matchCount} 场 · 场均 xG ${U.fmt(s.avgXg, 2)}`,
        mark: '02',
      },
      {
        label: '主场胜率',
        value: U.pct(s.homeWinRate),
        sub: `客胜 ${U.pct(s.awayWinRate)} · 平局 ${U.pct(s.drawRate)}`,
        mark: '03',
      },
      {
        label: '大 2.5 球',
        value: U.pct(s.over25Rate),
        sub: `双方进球 ${U.pct(s.bttsRate)}`,
        mark: '04',
      },
      {
        label: '零封率',
        value: U.pct(s.cleanSheetRate),
        sub: `每队场均失球 ${U.fmt(s.avgGoals / 2, 2)}`,
        mark: '05',
      },
      {
        label: '积分差',
        value: String(s.pointsGap),
        sub: `榜首 ${champ.pts} · 榜尾 ${analysis.teams[analysis.teams.length - 1].pts}`,
        mark: '06',
      },
    ];
    $('#kpis').innerHTML = cards.map((c) => `
      <article class="kpi ${c.cls || ''}">
        <span class="kpi-mark">${c.mark}</span>
        <span class="kpi-label">${c.label}</span>
        <strong class="kpi-value">${U.esc(c.value)}</strong>
        <span class="kpi-sub">${U.esc(c.sub)}</span>
      </article>`).join('');
  }

  /* -------------------------------------------------------------- overview */

  function scatterSubText(useXg) {
    return useXg
      ? '横轴场均 xG，纵轴场均 xGA（越靠上防守越好）；圆点大小 = 积分，xG 为预期进球'
      : '横轴场均进球，纵轴场均失球（越靠上防守越好）；圆点大小 = 积分，点击查看详情';
  }

  function renderOverview(analysis) {
    C.renderScatter($('#scatterChart'), analysis, openTeam, state.scatterMetric);
    C.renderBars($('#barChart'), analysis, state.barMode, openTeam);
    $$('#barToggle .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.barMode));
    $$('#scatterToggle .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.metric === state.scatterMetric));
    const sub = $('#scatterSub');
    if (sub) sub.textContent = scatterSubText(state.scatterMetric === 'xg');
    renderScatterLegend(analysis);
    renderPodium(analysis);
    renderInsight(analysis);
    renderPrediction(analysis, analysis.teams.slice(0, 2));
  }

  function renderScatterLegend(analysis) {
    const zones = analysis.summary.zones || [];
    const color = (tier) => (tier === 'ucl' ? 'lime' : tier === 'euro' ? 'sky' : tier === 'rel' ? 'red' : 'grey');
    const items = zones.map((z) => `<span><i class="legend-dot ${color(z.tier)}"></i>${U.esc(z.short)}</span>`);
    if (analysis.teams.some((t) => t.tier === 'mid')) {
      items.push('<span><i class="legend-dot grey"></i>中游</span>');
    }
    items.push('<span class="legend-note">虚线为联赛平均</span>');
    const el = $('#scatterLegend');
    if (el) el.innerHTML = items.join('');
  }

  function renderPodium(analysis) {
    const top = analysis.teams.slice(0, 5);
    const complete = DATA.meta.complete;
    const zones = analysis.summary.zones || [];
    const topZone = zones[0] || { short: '前四' };
    const nextZone = zones[1] || { short: '5–6' };
    const rows = top.map((t) => `
      <button type="button" class="podium-row ${t.rank === 1 ? 'champ' : ''}" data-team="${t.i}">
        <span class="podium-rank r${t.rank}">${t.rank}</span>
        <span class="podium-team"><b>${U.esc(t.name)}</b><em>${U.esc(t.code)} · 净胜球 ${U.signed(t.gd)}</em></span>
        <span class="podium-form">${formBadges(t.form, t.matches.slice(-5), analysis.byIndex)}</span>
        <span class="podium-pts"><b>${t.pts}</b><em>分</em></span>
      </button>`).join('');
    $('#podiumCard').innerHTML = `
      <header class="card-head">
        <div><h2>积分榜前五</h2><p>${complete ? '冠军' : '领跑'} ${U.esc(analysis.summary.champion.name)} · ${U.esc(topZone.short)} 平均 ${U.fmt(analysis.summary.topZoneAvgPts, 1)} 分</p></div>
        <span class="soft-badge">TOP 5</span>
      </header>
      <div class="podium-list">${rows}</div>
      <div class="podium-foot">
        <span><i class="legend-dot gold"></i>${complete ? '冠军' : '榜首'}</span>
        <span><i class="legend-dot lime"></i>${U.esc(topZone.short)}</span>
        <span><i class="legend-dot sky"></i>${U.esc(nextZone.short)}</span>
        <span class="podium-gap">${complete ? '冠军' : '榜首'}领先榜尾 <b>${analysis.summary.pointsGap}</b> 分</span>
      </div>`;
  }

  function renderInsight(analysis) {
    const teams = analysis.teams;
    const s = analysis.summary;
    const champ = s.champion;
    const second = teams[1];
    const topAttack = teams.slice().sort((a, b) => b.gfpg - a.gfpg)[0];
    const topDefense = teams.slice().sort((a, b) => a.gapg - b.gapg)[0];
    const topXg = teams.slice().sort((a, b) => b.xgpg - a.xgpg)[0];
    const score = (m) => {
      const h = analysis.byIndex[m.h];
      const a = analysis.byIndex[m.a];
      return `${h.name} ${m.hg}-${m.ag} ${a.name}`;
    };
    const facts = [
      { label: '最大比分', value: score(s.biggestWin), sub: `${U.dateShort(s.biggestWin.date)} · 净胜 ${s.biggestWin.margin} 球`, team: analysis.byIndex[s.biggestWin.h] },
      { label: '单场最多进球', value: score(s.highestScoring), sub: `共 ${s.highestScoring.hg + s.highestScoring.ag} 球`, team: analysis.byIndex[s.highestScoring.h] },
      { label: '最佳进攻', value: `${topAttack.name} ${U.fmt(topAttack.gfpg, 2)}`, sub: `场均进球 · 共 ${topAttack.gf} 球`, team: topAttack },
      { label: '最佳防守', value: `${topDefense.name} ${U.fmt(topDefense.gapg, 2)}`, sub: `场均失球 · ${topDefense.adv.cleanSheets} 场零封`, team: topDefense },
    ];
    const complete = DATA.meta.complete;
    const leadWord = complete ? '夺冠' : '领跑';
    const gap = champ.pts - second.pts;
    $('#insightCard').innerHTML = `
      <header class="card-head">
        <div><h2>赛季速览</h2><p>由 ${s.matchCount} 场赛果自动计算</p></div>
        <span class="soft-badge">INSIGHT</span>
      </header>
      <p class="insight-lead">${U.esc(champ.name)}以 <b>${champ.pts}</b> 分${leadWord}，领先 ${U.esc(second.name)} <b>${gap}</b> 分；${U.esc(topAttack.name)}场均攻入 <b>${U.fmt(topAttack.gfpg, 2)}</b> 球，${U.esc(topDefense.name)}场均仅失 <b>${U.fmt(topDefense.gapg, 2)}</b> 球。xG 最高的是 ${U.esc(topXg.name)}（场均 <b>${U.fmt(topXg.xgpg, 2)}</b>）。</p>
      <div class="fact-grid">
        ${facts.map((f) => `
          <button type="button" class="fact" data-team="${f.team.i}">
            <span class="fact-label">${f.label}</span>
            <strong>${U.esc(f.value)}</strong>
            <em>${U.esc(f.sub)}</em>
          </button>`).join('')}
      </div>`;
  }

  /* ---------------------------------------------------------------- table */

  const COLUMNS = [
    { key: 'rank', label: '#', cls: 'c-rank', sortable: true, align: 'center' },
    { key: 'team', label: '球队', cls: 'c-team', sortable: true, align: 'left' },
    { key: 'p', label: '场', cls: 'c-num', sortable: true },
    { key: 'w', label: '胜', cls: 'c-num', sortable: true },
    { key: 'd', label: '平', cls: 'c-num', sortable: true },
    { key: 'l', label: '负', cls: 'c-num', sortable: true },
    { key: 'gf', label: '进', cls: 'c-num', sortable: true },
    { key: 'ga', label: '失', cls: 'c-num', sortable: true },
    { key: 'gd', label: '净', cls: 'c-num', sortable: true },
    { key: 'pts', label: '分', cls: 'c-num strong', sortable: true },
    { key: 'form', label: '近 5 场', cls: 'c-form', sortable: false },
    { key: 'ppg', label: '场均积分', cls: 'c-num wide', sortable: true },
    { key: 'cs', label: '零封', cls: 'c-num wide', sortable: true },
    { key: 'injuries', label: '伤停', cls: 'c-num wide', sortable: true },
    { key: 'cmp', label: '', cls: 'c-act', sortable: false },
  ];

  function filteredTeams(analysis) {
    const q = state.query.trim().toLowerCase();
    let rows = analysis.teams;
    if (q) {
      rows = rows.filter((t) => `${t.name} ${t.en} ${t.code}`.toLowerCase().includes(q));
    }
    const key = state.sortKey;
    const dir = state.sortDir === 'asc' ? 1 : -1;
    const value = (t) => {
      if (key === 'team') return t.name;
      if (key === 'cs') return t.adv.cleanSheets;
      if (key === 'injuries') return (t.squad?.injuries || []).length;
      if (key === 'form') return t.formPts;
      return t[key];
    };
    return rows.slice().sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      if (typeof av === 'string') return av.localeCompare(bv, 'zh-Hans-CN') * dir;
      return (av - bv) * dir;
    });
  }

  function renderTable(analysis) {
    const selected = ensureCompare(analysis);
    const rows = filteredTeams(analysis);
    const showInjuries = analysis.league.hasSquads !== false;
    const columns = COLUMNS.filter((col) => col.key !== 'injuries' || showInjuries);
    const table = rows.length ? `
      <table class="standings">
        <thead><tr>${columns.map((col) => {
          if (!col.sortable) return `<th scope="col" class="${col.cls}">${col.label}</th>`;
          return `<th scope="col" class="${col.cls}"><button type="button" class="sort-btn" data-sort="${col.key}"
            aria-label="按${col.label}排序">${col.label}${sortArrow(col.key)}</button></th>`;
        }).join('')}</tr></thead>
        <tbody>${rows.map((t) => {
          const isSel = selected.includes(t.i);
          const injCount = (t.squad?.injuries || []).length;
          const keyInjCount = (t.squad?.injuries || []).filter((p) => p.key).length;
          const impact = t.squad?.injuryImpact;
          return `<tr class="team-row tier-${t.tier}" data-team="${t.i}" tabindex="0" aria-label="${U.esc(t.name)}，第 ${t.rank} 名，${t.pts} 分">
            <td class="c-rank"><span class="rank">${t.rank}</span></td>
            <td class="c-team"><span class="team-code">${U.esc(t.code)}</span><span class="team-nm">${U.esc(t.name)}</span></td>
            <td class="c-num">${t.p}</td>
            <td class="c-num">${t.w}</td>
            <td class="c-num">${t.d}</td>
            <td class="c-num">${t.l}</td>
            <td class="c-num">${t.gf}</td>
            <td class="c-num">${t.ga}</td>
            <td class="c-num">${U.signed(t.gd)}</td>
            <td class="c-num strong">${t.pts}</td>
            <td class="c-form">${formBadges(t.form, t.matches.slice(-5), analysis.byIndex)}</td>
            <td class="c-num wide">${U.fmt(t.ppg, 2)}</td>
            <td class="c-num wide">${t.adv.cleanSheets}</td>
            ${showInjuries ? `<td class="c-num wide ${injCount ? 'inj-count' : ''} ${impact ? 'impact-' + impact.level : ''}" title="伤停 ${injCount} 人，其中关键球员 ${keyInjCount} 人${impact ? `；影响 ${impact.label}（缺阵身价 ${U.fmt(impact.pct, 1)}%）` : ''}">${injCount}${keyInjCount ? '<i class="key-dot"></i>' : ''}${impact && impact.level === 'high' ? '<i class="impact-dot"></i>' : ''}</td>` : ''}
            <td class="c-act"><button type="button" class="cmp-toggle ${isSel ? 'on' : ''}" data-cmp="${t.i}"
              aria-pressed="${isSel}" aria-label="${isSel ? '移出对比' : '加入对比'}" title="${isSel ? '移出对比' : '加入对比'}">${isSel ? '✓' : '+'}</button></td>
          </tr>`;
        }).join('')}</tbody>
      </table>` : `<div class="empty-state"><strong>没有找到匹配的球队</strong><span>试试中文名、英文名或三字母缩写</span></div>`;
    $('#standingsWrap').innerHTML = table;
    const narrow = window.matchMedia('(max-width: 620px)').matches;
    $('#tableHint').textContent = state.query
      ? `筛选出 ${rows.length} 支球队`
      : narrow
        ? '左右滑动查看完整数据'
        : '点击表头排序 · 点击球队查看详情';
    const zones = analysis.summary.zones || [];
    const color = (tier) => (tier === 'ucl' ? 'lime' : tier === 'euro' ? 'sky' : tier === 'rel' ? 'red' : 'muted');
    $('#tableLegend').innerHTML = `
      ${zones.map((z) => `<span><i class="legend-dot ${color(z.tier)}"></i>${U.esc(z.label)}</span>`).join('')}
      <span class="scroll-hint">左右滑动查看完整表格</span>
      <span class="legend-note">勾选 “+” 可加入球队对比（最多 ${MAX_COMPARE} 支）</span>`;
  }

  /* --------------------------------------------------------------- compare */

  function predictionPair(analysis, teams) {
    const saved = state.predictByLeague[analysis.league.id] || {};
    let home = Number(saved.home);
    let away = Number(saved.away);
    if (!Number.isInteger(home) || !analysis.byIndex[home]) {
      home = teams[0] ? teams[0].i : 0;
    }
    if (!Number.isInteger(away) || !analysis.byIndex[away] || away === home) {
      const candidate = teams.find((t) => t.i !== home);
      away = candidate ? candidate.i : (home + 1) % analysis.teams.length;
    }
    state.predictByLeague[analysis.league.id] = { home, away };
    return { home, away };
  }

  function renderHtftMatrix(htft) {
    if (!htft) {
      return '<div class="htft-empty">半全场预测仅支持五大联赛。欧冠 / 欧联 / 欧协联暂未采集半场历史数据。</div>';
    }
    const topKey = htft.top && htft.top[0] ? htft.top[0].key : '';
    const colLabels = ['全场主胜', '全场平', '全场客胜'];
    const rowLabels = ['半场主胜', '半场平', '半场客胜'];
    return `<div class="htft-wrap" role="table" aria-label="半全场胜平负概率">
      <span class="htft-axis">半场 \\ 全场</span>
      ${colLabels.map((label) => `<span class="htft-col-head">${label}</span>`).join('')}
      ${htft.grid.map((row, i) => `
        <span class="htft-row-label">${rowLabels[i]}</span>
        ${row.map((c) => `<span class="htft-cell ${c.key === topKey ? 'top' : ''}" role="cell" aria-label="${c.label} ${Math.round(c.p)}%"><b>${c.label}</b><strong>${Math.round(c.p)}%</strong></span>`).join('')}
      `).join('')}
    </div>`;
  }

  function renderPrediction(analysis, teams) {
    const homeSelect = $('#predictHome');
    const awaySelect = $('#predictAway');
    if (!homeSelect || !awaySelect) return;
    const { home, away } = predictionPair(analysis, teams);
    const options = analysis.teams.map((t) =>
      `<option value="${t.i}">${U.esc(t.name)}（第 ${t.rank} 名）</option>`).join('');
    homeSelect.innerHTML = options;
    awaySelect.innerHTML = options;
    homeSelect.value = String(home);
    awaySelect.value = String(away);

    const p = A.predictMatch(analysis, home, away);
    const round = (v) => `${Math.round(v)}%`;
    $('#predictHomePct').textContent = round(p.homeWin);
    $('#predictDrawPct').textContent = round(p.draw);
    $('#predictAwayPct').textContent = round(p.awayWin);
    const bar = $('#predictBar');
    if (bar) {
      bar.querySelector('.pred-home').style.width = `${p.homeWin}%`;
      bar.querySelector('.pred-draw').style.width = `${p.draw}%`;
      bar.querySelector('.pred-away').style.width = `${p.awayWin}%`;
    }
    const meta = $('#predictMeta');
    if (meta) {
      meta.textContent = `预期进球：主 ${U.fmt(p.lambdaHome, 2)} · 客 ${U.fmt(p.lambdaAway, 2)} · 样本 ${p.sample.home}+${p.sample.away} 场 · ${p.model}`;
    }
    const injuryBox = $('#predictInjury');
    if (injuryBox) {
      const hInj = p.injury?.home;
      const aInj = p.injury?.away;
      if (hInj && aInj && (hInj.pct || aInj.pct)) {
        const hit = (x) => `伤停 ${U.fmt(x.pct, 1)}% · 进攻 ${U.fmt((1 - x.attack) * 100, 1)}%↓ / 失球 ${U.fmt((x.defense - 1) * 100, 1)}%↑`;
        injuryBox.innerHTML = `<span>伤停修正</span><b>主 ${U.esc(hit(hInj))}</b><b>客 ${U.esc(hit(aInj))}</b>`;
      } else {
        injuryBox.textContent = '伤停修正：双方暂无可用伤停数据';
      }
    }

    const totalBox = $('#predictTotals');
    if (totalBox) {
      const groups = p.totalGroups || [];
      const maxP = Math.max(...groups.map((g) => g.p), 0.01);
      totalBox.innerHTML = groups.map((g) => `
        <div class="pred-total-cell ${g.p === maxP ? 'top' : ''}">
          <span>${U.esc(g.label)}</span>
          <b>${Math.round(g.p)}%</b>
          <span class="pred-total-bar"><i style="width:${Math.max(4, (g.p / maxP) * 100).toFixed(1)}%"></i></span>
        </div>`).join('');
      const foot = $('#predictTotalFoot');
      if (foot) {
        foot.textContent = `预期总进球 ${U.fmt(p.expectedTotal, 2)} · 大 2.5 ${round(p.over25)} · 小 2.5 ${round(100 - p.over25)}`;
      }
    }
    const overBadge = $('#predictOver25');
    if (overBadge) overBadge.textContent = `大 2.5 ${round(p.over25)}`;
    const bttsBadge = $('#predictBtts');
    if (bttsBadge) bttsBadge.textContent = `双方进球 ${round(p.btts)}`;
    const scoreBox = $('#predictScores');
    if (scoreBox) {
      scoreBox.innerHTML = (p.topScores || []).map((s, i) => `
        <div class="pred-score-item ${i === 0 ? 'top' : ''}">
          <span class="pred-score-rank">${String(i + 1).padStart(2, '0')}</span>
          <b>${s.home} <i>-</i> ${s.away}</b>
          <em>${round(s.p)}</em>
        </div>`).join('');
    }

    const htftBox = $('#predictHtft');
    if (htftBox) {
      const htft = p.htft;
      const htftBadge = $('#predictHtftTop');
      const htftFoot = $('#predictHtftFoot');
      htftBox.innerHTML = renderHtftMatrix(htft);
      if (htft) {
        if (htftBadge) htftBadge.textContent = `最可能 ${htft.top[0].label} ${round(htft.top[0].p)}`;
        if (htftFoot) htftFoot.textContent = `半场主队进球占比 ${U.fmt(htft.shareHome * 100, 1)}% · 客队 ${U.fmt(htft.shareAway * 100, 1)}%；基于半场/全场进球拆分模型，仅五大联赛提供`;
      } else {
        if (htftBadge) htftBadge.textContent = '仅五大联赛';
        if (htftFoot) htftFoot.textContent = '欧冠 / 欧联 / 欧协联暂无半场历史数据，暂不提供半全场预测';
      }
    }
  }

  function renderCompare(analysis) {
    const selected = ensureCompare(analysis);
    const teams = selected.map((i) => analysis.byIndex[i]);
    const available = analysis.teams.filter((t) => !selected.includes(t.i));

    $('#compareChips').innerHTML = teams.length
      ? teams.map((t, i) => `
        <span class="cmp-chip" style="--c:${SERIES[i % SERIES.length]}">
          <i></i>${U.esc(t.name)}<span class="cmp-chip-rank">#${t.rank}</span>
          <button type="button" data-remove="${t.i}" aria-label="移出 ${U.esc(t.name)}">×</button>
        </span>`).join('')
      : '<span class="muted">尚未选择球队</span>';

    $('#compareSelect').innerHTML = available.length
      ? available.map((t) => `<option value="${t.i}">${U.esc(t.name)}（第 ${t.rank} 名）</option>`).join('')
      : '<option value="">没有可添加的球队</option>';
    $('#compareSelect').disabled = !available.length || teams.length >= MAX_COMPARE;
    $('#compareAdd').disabled = !available.length || teams.length >= MAX_COMPARE;
    $('#compareClear').disabled = !teams.length;

    if (!teams.length) {
      $('#radarChart').innerHTML = `<div class="empty-state tall"><strong>选择球队开始对比</strong><span>从上方下拉框添加 2–4 支同联赛球队</span></div>`;
      $('#compareTable').innerHTML = '';
      $('#compareNote').textContent = '雷达图为同联赛内百分位，100 代表该项联赛最佳。';
      return;
    }

    C.renderRadar($('#radarChart'), analysis, teams);

    const header = `<thead><tr><th scope="col" class="cmp-metric">指标</th>${teams.map((t) => `
      <th scope="col"><span class="cmp-th"><i style="background:${SERIES[teams.indexOf(t) % SERIES.length]}"></i>${U.esc(t.name)}</span></th>`).join('')}</tr></thead>`;
    const body = analysis.tableMetrics.map((metric) => {
      const values = teams.map((t) => metric.get(t));
      const best = metric.invert ? Math.min(...values) : Math.max(...values);
      const cells = teams.map((t, i) => {
        const v = values[i];
        const formatted = metric.percent ? U.pct(v, metric.digits) : U.fmt(v, metric.digits);
        const isBest = values.length > 1 && v === best && values.some((x) => x !== v);
        return `<td class="cmp-val ${isBest ? 'cmp-best' : ''}">${formatted}</td>`;
      }).join('');
      return `<tr><th scope="row" class="cmp-metric">${metric.label}${metric.invert ? '<span class="lower-is-better">低者优</span>' : ''}</th>${cells}</tr>`;
    }).join('');
    const coachRow = `<tr><th scope="row" class="cmp-metric">主教练</th>${teams.map((t) => `
      <td class="cmp-val" title="${U.esc(t.coach ? `${t.coach.nameZh || t.coach.name}${t.coach.nameZh ? ' / ' + t.coach.name : ''}${t.coach.countryName ? ' · ' + t.coach.countryName : ''}` : '暂无主教练数据')}">${U.esc(t.coach?.nameZh || t.coach?.name || '—')}</td>`).join('')}</tr>`;
    const impactRow = `<tr><th scope="row" class="cmp-metric">伤停影响</th>${teams.map((t) => {
      const impact = t.squad?.injuryImpact;
      return `<td class="cmp-val ${impact ? 'impact-' + impact.level : ''}" title="${impact ? `缺阵身价占阵容 ${U.fmt(impact.pct, 1)}% · 关键 ${impact.keyCount} 人` : '暂无阵容/伤停数据'}">${impact ? `${U.esc(impact.label)} ${U.fmt(impact.pct, 1)}%` : '—'}</td>`;
    }).join('')}</tr>`;

    $('#compareTable').innerHTML = `
      <table class="cmp-table">${header}<tbody>${body}${coachRow}${impactRow}</tbody></table>
      <p class="cmp-note">百分位 = 同联赛内相对排名；高亮为该指标最佳。主教练为 FotMob 当前数据，伤停影响 = 缺阵身价加权占比。</p>`;
    $('#compareNote').textContent = teams.length < 2
      ? '再添加 1 支球队即可进行对比；雷达图展示各队六维能力百分位。'
      : '雷达图与表格均为同联赛内对比；百分位 100 = 联赛最佳。';
  }

  function syncCompareButtons(analysis) {
    const selected = ensureCompare(analysis);
    $$('#standingsWrap .cmp-toggle').forEach((btn) => {
      const i = Number(btn.dataset.cmp);
      const on = selected.includes(i);
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? '移出对比' : '加入对比');
      btn.title = on ? '移出对比' : '加入对比';
      btn.textContent = on ? '✓' : '+';
    });
  }

  function toggleCompare(analysis, idx) {
    const selected = ensureCompare(analysis);
    const pos = selected.indexOf(idx);
    if (pos >= 0) {
      selected.splice(pos, 1);
    } else {
      if (selected.length >= MAX_COMPARE) {
        toast(`最多同时对比 ${MAX_COMPARE} 支球队`);
        return;
      }
      selected.push(idx);
    }
    state.compareByLeague[analysis.league.id] = selected;
    renderCompare(analysis);
    syncCompareButtons(analysis);
    const t = analysis.byIndex[idx];
    if (state.tab !== 'compare') {
      toast(pos >= 0 ? `已将 ${t.name} 移出对比` : `已加入 ${t.name}（${selected.length}/${MAX_COMPARE}）`);
    }
  }

  /* --------------------------------------------------------------- players */

  function playerInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function playerRows(rows, type) {
    if (!rows || !rows.length) {
      return `<div class="empty-state"><strong>暂无球员数据</strong><span>等待数据源更新</span></div>`;
    }
    const unit = type === 'goals' ? '球' : '助攻';
    return rows.map((p, i) => {
      const displayName = p.nameZh || p.name;
      const photo = p.photo
        ? `<img src="${U.esc(p.photo)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`
        : '';
      return `
      <div class="player-row ${i < 3 ? 'top' : ''}">
        <span class="player-rank">${String(i + 1).padStart(2, '0')}</span>
        <span class="player-avatar ${p.photo ? 'has-photo' : ''}">
          ${photo}<span class="player-avatar-fallback">${U.esc(playerInitials(p.name))}</span>
        </span>
        <span class="player-info">
          <b title="${U.esc(p.name)}">${U.esc(displayName)}</b>
          <em title="${U.esc(p.teamFull || p.team)}">${p.nameZh ? `${U.esc(p.name)} · ` : ''}${U.esc(p.teamZh || p.team)} · ${p.apps} 场</em>
        </span>
        <strong class="player-value">${p.value}<small>${unit}</small></strong>
      </div>`;
    }).join('');
  }

  function renderPlayers(analysis) {
    const players = analysis.league.players || { goals: [], assists: [] };
    const meta = DATA.meta;
    const sub = $('#playersSub');
    if (sub) {
      sub.textContent = analysis.league.format === 'ucl'
        ? `${analysis.league.name} · ${meta.season} · 球员榜暂未接入`
        : `${analysis.league.name} · ${meta.season} · 截至 ${U.dateShort(meta.playerAsOf)} · 进球/助攻 Top 10`;
    }
    $('#scorersList').innerHTML = playerRows(players.goals, 'goals');
    $('#assistsList').innerHTML = playerRows(players.assists, 'assists');
  }

  /* --------------------------------------------------------------- matches */

  function monthLabel(ym) {
    const [year, month] = String(ym).split('-');
    return `${year}年${Number(month)}月`;
  }

  function renderMatches(analysis) {
    const months = analysis.summary.months;
    const latestMonth = months[0];
    const activeMonth = state.month === 'latest' ? latestMonth : state.month;
    const monthOptions = [
      `<option value="latest">最新月份（${monthLabel(latestMonth)}）</option>`,
      '<option value="all">全部日期</option>',
      ...months.map((m) => `<option value="${m}">${monthLabel(m)}</option>`),
    ].join('');
    $('#monthSelect').innerHTML = monthOptions;
    $('#monthSelect').value = state.month === 'all' ? 'all' : (state.month === 'latest' ? 'latest' : state.month);

    $('#matchTeamSelect').innerHTML = '<option value="all">全部球队</option>' + analysis.teams.map((t) =>
      `<option value="${t.i}">${U.esc(t.name)}</option>`).join('');
    $('#matchTeamSelect').value = state.matchTeam === 'all' || !analysis.byIndex[Number(state.matchTeam)]
      ? 'all'
      : String(state.matchTeam);

    let list = analysis.matches.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (state.month !== 'all') list = list.filter((m) => m.date.slice(0, 7) === activeMonth);
    if (state.matchTeam !== 'all') {
      const idx = Number(state.matchTeam);
      list = list.filter((m) => m.h === idx || m.a === idx);
    }

    $('#matchCount').textContent = `显示 ${list.length} / ${analysis.matches.length} 场`;

    if (!list.length) {
      $('#matchesList').innerHTML = `<div class="empty-state"><strong>没有符合条件的比赛</strong><span>调整月份或球队筛选</span></div>`;
      return;
    }

    const groups = new Map();
    for (const m of list) {
      if (!groups.has(m.date)) groups.set(m.date, []);
      groups.get(m.date).push(m);
    }
    const focusIdx = state.matchTeam === 'all' ? -1 : Number(state.matchTeam);
    const html = Array.from(groups.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, matches]) => {
        const rows = matches.map((m) => {
          const h = analysis.byIndex[m.h];
          const a = analysis.byIndex[m.a];
          const hw = m.hg > m.ag;
          const aw = m.ag > m.hg;
          const focus = m.h === focusIdx || m.a === focusIdx;
          return `<div class="match-row ${focus ? 'focus' : ''}">
            <button type="button" class="match-team home ${hw ? 'win' : ''}" data-team="${h.i}">${U.esc(h.name)}</button>
            <span class="match-score ${hw ? 'home-win' : aw ? 'away-win' : ''}"><b class="${hw ? 'win' : ''}">${m.hg}</b><i>:</i><b class="${aw ? 'win' : ''}">${m.ag}</b></span>
            <button type="button" class="match-team away ${aw ? 'win' : ''}" data-team="${a.i}">${U.esc(a.name)}</button>
          </div>`;
        }).join('');
        return `<section class="day-group"><header><h3>${U.dateLong(date)}</h3><span>${matches.length} 场</span></header><div class="match-list ${state.matchTeam !== 'all' || matches.length <= 2 ? 'single' : ''}">${rows}</div></section>`;
      }).join('');

    $('#matchesList').innerHTML = html;
  }

  /* ------------------------------------------------------------- fixtures */

  function fixtureDateLabel(date) {
    const parts = String(date || '').split('-');
    return parts.length === 3 ? `${Number(parts[1])}月${Number(parts[2])}日` : date;
  }

  function fixturePrediction(match) {
    if (fixturePredCache.has(match.id)) return fixturePredCache.get(match.id);
    let result = null;
    const league = DATA.leagues.find((lg) => lg.id === match.league);
    if (league) {
      const analysis = getAnalysis(league.id);
      const pick = (code, en, zh) => analysis.teams.find((t) => t.code === code)
        || analysis.teams.find((t) => t.en === en)
        || analysis.teams.find((t) => t.name === zh);
      const home = pick(match.homeCode, match.home, match.homeZh);
      const away = pick(match.awayCode, match.away, match.awayZh);
      if (home && away && home.i !== away.i) {
        result = A.predictMatch(analysis, home.i, away.i);
      }
    }
    fixturePredCache.set(match.id, result);
    return result;
  }

  function fixtureForecast(p) {
    if (!p) {
      return '<div class="fixture-forecast unavailable"><span>暂无预测数据</span></div>';
    }
    const totalTop = (p.totalGroups || []).slice().sort((a, b) => b.p - a.p)[0];
    const scores = (p.topScores || []).slice(0, 2);
    return `<div class="fixture-forecast">
      <div class="fx-block">
        <span class="fx-label">胜平负</span>
        <div class="fx-probs">
          <span class="fx-prob home"><i>主胜</i><b>${Math.round(p.homeWin)}%</b></span>
          <span class="fx-prob draw"><i>平</i><b>${Math.round(p.draw)}%</b></span>
          <span class="fx-prob away"><i>客胜</i><b>${Math.round(p.awayWin)}%</b></span>
        </div>
      </div>
      <div class="fx-block">
        <span class="fx-label">总进球</span>
        <div class="fx-total"><b>${U.fmt(p.expectedTotal, 1)}</b><span>球</span><em>大 2.5 ${Math.round(p.over25)}%</em></div>
        <span class="fx-sub">最可能 ${U.esc(totalTop ? totalTop.label : '—')} · 小 2.5 ${Math.round(100 - p.over25)}%</span>
      </div>
      <div class="fx-block scores">
        <span class="fx-label">比分</span>
        <div class="fx-scores">${scores.map((s) => `<span class="fx-score"><b>${s.home}-${s.away}</b><em>${Math.round(s.p)}%</em></span>`).join('')}</div>
        <span class="fx-sub">最可能前二比分</span>
      </div>
      ${p.htft ? `<div class="fx-block htft">
        <span class="fx-label">半全场</span>
        <div class="fx-htft">${p.htft.grid.reduce((all, row) => all.concat(row), []).map((c) => `<span class="fx-htft-cell ${c.key === p.htft.top[0].key ? 'top' : ''}"><b>${c.label}</b><em>${Math.round(c.p)}%</em></span>`).join('')}</div>
      </div>` : '<div class="fx-block htft"><span class="fx-label">半全场</span><span class="fx-sub">仅五大联赛提供</span></div>'}
    </div>`;
  }

  function renderFixtures() {
    const wrap = $('#fixtureDays');
    if (!wrap) return;
    const fixtures = DATA.fixtures || {};
    const all = (fixtures.matches || []).filter((m) => {
      const t = Date.parse(m.kickoff);
      return Number.isFinite(t) && t > Date.now() && t <= Date.now() + 7 * 86400000;
    });
    const counts = {};
    all.forEach((m) => { counts[m.league] = (counts[m.league] || 0) + 1; });

    const filterWrap = $('#fixtureFilters');
    if (filterWrap) {
      filterWrap.innerHTML = [['all', '全部', all.length], ...DATA.leagues.map((lg) => [lg.id, lg.name, counts[lg.id] || 0])]
        .map(([id, name, n]) => `
          <button type="button" class="fixture-filter ${state.fixtureLeague === id ? 'active' : ''} ${n === 0 && id !== 'all' ? 'empty' : ''}"
            data-fixture-league="${id}" aria-pressed="${state.fixtureLeague === id}">
            ${U.esc(name)}<span>${n}</span>
          </button>`).join('');
    }

    const metaBox = $('#fixturesMeta');
    if (metaBox) {
      const meta = DATA.meta || {};
      const range = all.length
        ? `${fixtureDateLabel(all[0].date)} – ${fixtureDateLabel(all[all.length - 1].date)}`
        : '未来 7 天';
      metaBox.innerHTML = `
        <span class="meta-chip"><b>${all.length}</b> 场比赛</span>
        <span class="meta-chip"><b>${U.dateShort(meta.fixturesFetchedDate)}</b> 更新</span>
        <span class="meta-chip"><b>${U.dateShort(meta.fixturesNextRefresh)}</b> 下次更新</span>
        <span class="meta-chip ok"><i class="live-dot"></i><b>${meta.fixturesRefreshDays || 3}</b> 天一次</span>`;
    }

    const selected = state.fixtureLeague;
    const visible = selected === 'all' ? all : all.filter((m) => m.league === selected);
    const zeros = DATA.leagues.filter((lg) => !counts[lg.id]).map((lg) => lg.name);
    const note = $('#fixtureNote');
    if (note) {
      const meta = DATA.meta || {};
      note.innerHTML = `赛程来自 <a href="${U.esc(fixtures.sourceUrl || 'https://www.espn.com/soccer/')}" target="_blank" rel="noopener noreferrer">${U.esc(fixtures.source || 'ESPN')}</a>，按北京时间展示；更新于 ${U.esc(meta.fixturesFetchedDate || '—')}，每 ${meta.fixturesRefreshDays || 3} 天更新一次（下次 ${U.esc(meta.fixturesNextRefresh || '—')}）。胜平负、总进球、比分与半全场预测由本站联赛模型生成，仅供分析参考；半全场仅五大联赛提供。${zeros.length ? `当前 7 天暂无赛事：${zeros.join('、')}。` : ''}`;
    }

    if (!visible.length) {
      const name = selected === 'all' ? '未来一周' : (DATA.leagues.find((lg) => lg.id === selected) || {}).name || selected;
      wrap.innerHTML = `<div class="fixture-empty"><strong>${U.esc(name)}暂无已抓取赛程</strong><span>赛程每 3 天刷新一次；若已超出数据窗口，请等待下一次更新或查看赛果页。</span></div>`;
      return;
    }

    const groups = new Map();
    visible.forEach((m) => {
      if (!groups.has(m.date)) groups.set(m.date, []);
      groups.get(m.date).push(m);
    });

    wrap.innerHTML = Array.from(groups.entries()).map(([date, matches]) => `
      <section class="fixture-day">
        <header class="fixture-day-head">
          <div><b>${U.esc(fixtureDateLabel(date))}</b><span>${U.esc(matches[0].weekday || '')}</span></div>
          <em>${matches.length} 场</em>
        </header>
        <div class="fixture-list">
          ${matches.map((m) => `
            <article class="fixture-item" style="--c:${U.esc(m.leagueColor || '#a78bfa')}">
              <div class="fixture-top">
                <div class="fixture-when">
                  <b>${U.esc(m.time)}</b>
                  <span>${U.esc(m.leagueName)}</span>
                </div>
                <div class="fixture-teams">
                  <div class="fixture-team">
                    <span class="fixture-side">主</span>
                    <span class="fixture-code">${U.esc(m.homeCode || '')}</span>
                    <b>${U.esc(m.homeZh || m.home || '')}</b>
                  </div>
                  <div class="fixture-team">
                    <span class="fixture-side">客</span>
                    <span class="fixture-code">${U.esc(m.awayCode || '')}</span>
                    <b>${U.esc(m.awayZh || m.away || '')}</b>
                  </div>
                </div>
              </div>
              ${fixtureForecast(fixturePrediction(m))}
            </article>`).join('')}
        </div>
      </section>`).join('');
  }

  /* -------------------------------------------------------- league compare */

  function renderLeagues(currentAnalysis) {
    const all = DATA.leagues.map((lg) => getAnalysis(lg.id));
    const complete = DATA.meta.complete;
    const cards = all.map((a) => {
      const lg = a.league;
      const s = a.summary;
      return `<button type="button" class="league-card ${lg.id === state.leagueId ? 'current' : ''}" data-league="${lg.id}" style="--c:${lg.color}">
        <div class="league-card-head"><span class="league-swatch"></span><b>${U.esc(lg.name)}</b><em>${U.esc(lg.nameEn)}</em></div>
        <div class="league-card-champ"><span>${complete ? '冠军' : '榜首'}</span><strong>${U.esc(s.champion.name)}</strong><i>${s.champion.pts} 分</i></div>
        <div class="league-card-stats">
          <span><b>${U.fmt(s.avgGoals, 2)}</b><em>场均进球</em></span>
          <span><b>${U.pct(s.homeWinRate, 0)}</b><em>主胜率</em></span>
          <span><b>${U.pct(s.over25Rate, 0)}</b><em>大 2.5 球</em></span>
        </div>
      </button>`;
    }).join('');
    $('#leagueCards').innerHTML = cards;

    const rows = all.map((a) => {
      const s = a.summary;
      return `<tr class="${a.league.id === state.leagueId ? 'current' : ''}" data-league="${a.league.id}">
        <td class="c-team"><span class="league-swatch" style="background:${a.league.color}"></span><b>${U.esc(a.league.name)}</b></td>
        <td class="c-num">${s.teamCount}</td>
        <td class="c-num strong">${U.fmt(s.avgGoals, 2)}</td>
        <td class="c-num">${U.fmt(s.avgXg, 2)}</td>
        <td class="c-num">${U.pct(s.homeWinRate)}</td>
        <td class="c-num">${U.pct(s.drawRate)}</td>
        <td class="c-num">${U.pct(s.over25Rate)}</td>
        <td class="c-num">${U.fmt(s.avgGoals / 2, 2)}</td>
        <td class="c-team small">${U.esc(s.champion.name)}</td>
        <td class="c-num">${s.champion.pts}</td>
        <td class="c-num">${s.pointsGap}</td>
      </tr>`;
    }).join('');
    $('#leagueTableWrap').innerHTML = `
      <table class="standings league-table">
        <thead><tr>
          <th scope="col" class="c-team">联赛</th><th scope="col" class="c-num">队</th><th scope="col" class="c-num">场均进球</th>
          <th scope="col" class="c-num">场均 xG</th><th scope="col" class="c-num">主胜率</th><th scope="col" class="c-num">平局率</th><th scope="col" class="c-num">大 2.5</th>
          <th scope="col" class="c-num">场均失球</th><th scope="col" class="c-team">${complete ? '冠军' : '榜首'}</th>
          <th scope="col" class="c-num">${complete ? '冠军分' : '榜首分'}</th><th scope="col" class="c-num">积分差</th>
        </tr></thead><tbody>${rows}</tbody>
      </table>`;

    C.renderLeagueBars($('#leagueBarsGoals'), all.map((a) => ({
      id: a.league.id, label: a.league.name, value: a.summary.avgGoals, color: a.league.color,
    })), { fmt: (v) => U.fmt(v, 2) });

    C.renderLeagueBars($('#leagueBarsStyle'), all.map((a) => ({
      id: a.league.id, label: a.league.name, value: a.summary.over25Rate, color: a.league.color,
    })), { fmt: (v) => U.pct(v) });

    const maxGoals = all.slice().sort((a, b) => b.summary.avgGoals - a.summary.avgGoals)[0];
    const minGoals = all.slice().sort((a, b) => a.summary.avgGoals - b.summary.avgGoals)[0];
    const maxXg = all.slice().sort((a, b) => b.summary.avgXg - a.summary.avgXg)[0];
    const maxHome = all.slice().sort((a, b) => b.summary.homeWinRate - a.summary.homeWinRate)[0];
    const maxDraw = all.slice().sort((a, b) => b.summary.drawRate - a.summary.drawRate)[0];
    const minGap = all.slice().sort((a, b) => a.summary.pointsGap - b.summary.pointsGap)[0];
    $('#leagueInsight').innerHTML = `
      <p><b>${U.esc(maxGoals.league.name)}</b> 的场均进球最高（<b>${U.fmt(maxGoals.summary.avgGoals, 2)}</b>），<b>${U.esc(minGoals.league.name)}</b> 最低（${U.fmt(minGoals.summary.avgGoals, 2)}）。</p>
      <p><b>${U.esc(maxHome.league.name)}</b> 的主场优势最明显（主胜率 ${U.pct(maxHome.summary.homeWinRate)}），<b>${U.esc(maxDraw.league.name)}</b> 平局最多（${U.pct(maxDraw.summary.drawRate)}）。</p>
      <p><b>${U.esc(maxXg.league.name)}</b> 的场均 xG 最高（${U.fmt(maxXg.summary.avgXg, 2)}）；${complete ? '冠军' : '榜首'}与榜尾积分差最小的是 <b>${U.esc(minGap.league.name)}</b>（${minGap.summary.pointsGap} 分）。</p>`;
    $('#leagueCurrent').textContent = currentAnalysis.league.name;
  }

  /* ---------------------------------------------------------------- drawer */

  function openTeam(idx) {
    const analysis = getAnalysis();
    const t = analysis.byIndex[idx];
    if (!t) return;
    lastFocused = document.activeElement;
    const axes = analysis.radarAxes;
    const pctRows = axes.map((axis) => {
      const score = t.radar[axis.key] || 0;
      return `<div class="pct-row">
        <span class="pct-label" title="${U.esc(axis.desc)}">${axis.label}</span>
        <span class="pct-track"><i style="width:${score.toFixed(1)}%"></i></span>
        <b class="pct-score">${Math.round(score)}</b>
        <em class="pct-raw">${U.fmt(t.radarRaw[axis.key], axis.digits)}${axis.unit}</em>
      </div>`;
    }).join('');

    const last5 = t.matches.slice(-5).slice().reverse().map((m) => {
      const opp = analysis.byIndex[m.opp];
      return `<div class="last5-row">
        <span class="fx fx-${m.res.toLowerCase()}">${m.res}</span>
        <span class="last5-opp">${m.venue === 'H' ? '主' : '客'} vs ${U.esc(opp.name)}</span>
        <span class="last5-score">${m.gf} - ${m.ga}</span>
        <span class="last5-date">${U.dateShort(m.date)}</span>
      </div>`;
    }).join('');

    const bestWin = t.adv.maxWin ? `${analysis.byIndex[t.adv.maxWin.opp].name}（${t.adv.maxWin.venue === 'H' ? '主' : '客'}）${t.adv.maxWin.gf}-${t.adv.maxWin.ga}` : '—';
    const bestLoss = t.adv.maxLoss ? `${analysis.byIndex[t.adv.maxLoss.opp].name}（${t.adv.maxLoss.venue === 'H' ? '主' : '客'}）${t.adv.maxLoss.gf}-${t.adv.maxLoss.ga}` : '—';
    const selected = ensureCompare(analysis);
    const inCompare = selected.includes(t.i);
    const lg = analysis.league;
    const squad = t.squad || { players: [], injuries: [] };
    const squadPlayers = squad.players || [];
    const injuries = squad.injuries || [];
    const keyInjuries = injuries.filter((p) => p.key).length;
    const injuryImpact = squad.injuryImpact || null;
    const impactPositions = injuryImpact
      ? Object.entries(injuryImpact.byPosition || {}).filter(([, n]) => n).map(([pos, n]) => `${pos} ${n}`).join(' · ')
      : '';
    const coach = t.coach;
    const coachDisplay = coach ? (coach.nameZh || coach.name) : '';
    const coachOriginal = coach && coach.nameZh ? coach.name : '';
    const coachRecord = coach && coach.won != null
      ? `${coach.season || '2026/27'} · ${coach.won} 胜 ${coach.drawn} 平 ${coach.lost} 负 · ${U.fmt(coach.ppg, 2)} 分/场`
      : '';
    const coachMeta = coach
      ? [coachOriginal, coach.countryName, coach.age ? `${coach.age} 岁` : ''].filter(Boolean).join(' · ')
      : '';
    const injuryRows = injuries.map((p) => {
      const meta = [p.positionZh, p.number != null ? `#${p.number}` : '', p.nationality].filter(Boolean).join(' · ');
      const keyNote = p.key && p.keyReason ? ` · ${p.keyReason}` : '';
      const displayName = p.nameZh || p.name;
      const original = p.nameZh ? `${p.name} · ` : '';
      return `<div class="injury-row ${p.key ? 'key' : ''}">
        <span class="injury-badge ${p.suspension ? 'susp' : ''}">${p.suspension ? '停赛' : '伤停'}</span>
        <div class="injury-body"><b>${U.esc(displayName)}${p.key ? `<span class="key-tag" title="${U.esc(p.keyReason || '关键球员')}">关键</span>` : ''}</b><em>${U.esc(original)}${U.esc(meta)}${p.statusZh ? ` · ${U.esc(p.statusZh)}` : ''}${U.esc(keyNote)}</em></div>
      </div>`;
    }).join('');
    const squadGroups = [
      ['GK', '门将'],
      ['DF', '后卫'],
      ['MF', '中场'],
      ['FW', '前锋'],
    ].map(([key, label]) => {
      const list = squadPlayers.filter((p) => p.position === key);
      if (!list.length) return '';
      const rows = list.map((p) => {
        const meta = [p.age ? `${p.age}岁` : '', p.nationality].filter(Boolean).join(' · ');
        const displayName = p.nameZh || p.name;
        const original = p.nameZh ? `${p.name} · ` : '';
        return `<div class="squad-row">
          <span class="squad-num">${p.number != null ? p.number : '—'}</span>
          <span class="squad-player"><b>${U.esc(displayName)}</b><em>${U.esc(original)}${U.esc(meta || p.positionZh)}</em></span>
          ${p.status ? `<span class="squad-flag" title="${U.esc(p.statusZh || '伤停')}">${p.suspension ? '停' : '伤'}</span>` : ''}
        </div>`;
      }).join('');
      return `<div class="squad-group"><div class="squad-group-head"><span>${label}</span><em>${list.length} 人</em></div>${rows}</div>`;
    }).join('');

    $('#drawerRoot').innerHTML = `
      <div class="drawer-backdrop" data-close-drawer></div>
      <aside class="team-drawer" role="dialog" aria-modal="true" aria-label="${U.esc(t.name)}球队详情" tabindex="-1">
        <div class="drawer-head" style="--c:${lg.color}">
          <div class="drawer-title">
            <span class="drawer-rank">#${t.rank}</span>
            <div><h2>${U.esc(t.name)}</h2><p>${U.esc(t.en)} · ${U.esc(t.code)} · ${U.esc(lg.name)}</p></div>
          </div>
          <button type="button" class="icon-btn drawer-close" data-close-drawer aria-label="关闭详情">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
          <div class="drawer-stats">
            <div><b>${t.pts}</b><span>积分</span></div>
            <div><b>${U.fmt(t.ppg, 2)}</b><span>场均积分</span></div>
            <div><b>${U.signed(t.gd)}</b><span>净胜球</span></div>
            <div><b>${t.w}-${t.d}-${t.l}</b><span>胜-平-负</span></div>
          </div>
          <div class="drawer-form">${formBadges(t.form, t.matches.slice(-5), analysis.byIndex)}<span>近 5 场</span></div>
          ${squadPlayers.length
            ? `<div class="drawer-health"><span class="health-dot"></span>伤停 <b>${injuries.length}</b> 人 · 关键 <b class="key-number">${keyInjuries}</b> 人 · 阵容 <b>${squadPlayers.length}</b> 人</div>`
            : '<div class="drawer-health"><span class="health-dot"></span>该赛事暂未接入阵容/伤停</div>'}
        </div>
        <div class="drawer-body">
          ${coach ? `<section class="drawer-section">
            <div class="drawer-section-head"><h3>主教练</h3><span>${U.esc(coach.season || '2026/27')} · FotMob</span></div>
            <div class="coach-card">
              <span class="coach-mark">COACH</span>
              <div class="coach-main"><b>${U.esc(coachDisplay)}</b><em>${U.esc(coachMeta || '—')}</em></div>
              <div class="coach-record">${U.esc(coachRecord || '本赛季暂无执教记录')}</div>
            </div>
          </section>` : ''}
          <section class="drawer-section">
            <div class="drawer-section-head"><h3>赛季走势</h3><span>累计积分 · ${t.p} 场</span></div>
            <div class="spark-wrap" id="teamTrend"></div>
          </section>
          <section class="drawer-section">
            <div class="drawer-section-head"><h3>能力百分位</h3><span>同联赛内 0–100</span></div>
            <div class="pct-list">${pctRows}</div>
          </section>
          <section class="drawer-section">
            <div class="drawer-section-head"><h3>主客场拆分</h3><span>积分 / 场均积分</span></div>
            <div class="split-grid">
              <div class="split-card"><span class="split-tag">主场</span><strong>${t.home.pts} <em>分</em></strong><p>${t.home.w} 胜 ${t.home.d} 平 ${t.home.l} 负 · ${U.fmt(t.homePpg, 2)} 分/场</p><small>进 ${t.home.gf} / 失 ${t.home.ga}</small></div>
              <div class="split-card"><span class="split-tag">客场</span><strong>${t.away.pts} <em>分</em></strong><p>${t.away.w} 胜 ${t.away.d} 平 ${t.away.l} 负 · ${U.fmt(t.awayPpg, 2)} 分/场</p><small>进 ${t.away.gf} / 失 ${t.away.ga}</small></div>
            </div>
          </section>
          <section class="drawer-section">
            <div class="drawer-section-head"><h3>近 5 场</h3><span>由近及远</span></div>
            <div class="last5-list">${last5}</div>
          </section>
          <section class="drawer-section">
            <div class="drawer-section-head"><h3>伤停情况</h3><span>关键 ${keyInjuries} 人 · FotMob · ${U.dateShort(DATA.meta.squadAsOf)}</span></div>
            ${injuryImpact ? `<div class="injury-impact impact-${injuryImpact.level}">
              <div class="impact-head"><span>伤停影响</span><b>${U.esc(injuryImpact.label)}</b><em>缺阵身价占阵容 ${U.fmt(injuryImpact.pct, 1)}%</em></div>
              <div class="impact-bar"><i style="width:${Math.min(100, injuryImpact.pct)}%"></i></div>
              <div class="impact-meta">关键球员 ${injuryImpact.keyCount} 人 · 伤停 ${injuryImpact.count} 人${impactPositions ? ` · ${U.esc(impactPositions)}` : ''}</div>
            </div>` : ''}
            ${injuryRows || '<p class="squad-empty">暂无伤停记录</p>'}
          </section>
          <section class="drawer-section">
            <div class="drawer-section-head"><h3>赛季数据</h3><span>基于全部赛果</span></div>
            <div class="detail-grid">
              <span><em>零封场次</em><b>${t.adv.cleanSheets}</b></span>
              <span><em>未进球场次</em><b>${t.adv.failedToScore}</b></span>
              <span><em>大 2.5 球率</em><b>${U.pct(t.adv.over25Rate)}</b></span>
              <span><em>双方进球率</em><b>${U.pct(t.adv.bttsRate)}</b></span>
              <span><em>对前六场均积分</em><b>${U.fmt(t.adv.vsTop6.ppg, 2)}</b></span>
              <span><em>对后六场均积分</em><b>${U.fmt(t.adv.vsBottom6.ppg, 2)}</b></span>
              <span><em>对手平均积分</em><b>${U.fmt(t.adv.avgOppPts, 1)}</b></span>
              <span><em>最长连胜 / 不败</em><b>${t.adv.winStreak} / ${t.adv.unbeatenStreak}</b></span>
              <span><em>xG / xGA</em><b>${U.fmt(t.xg, 1)} / ${U.fmt(t.xga, 1)}</b></span>
              <span><em>场均 xG / xGA</em><b>${U.fmt(t.xgpg, 2)} / ${U.fmt(t.xgapg, 2)}</b></span>
              <span><em>进球 - xG</em><b>${U.signed(t.finishing, 1)}</b></span>
              <span><em>失球 - xGA</em><b>${U.signed(t.xgaDiff, 1)}</b></span>
            </div>
            <div class="detail-best">
              <p><em>最大胜利</em><b>${U.esc(bestWin)}</b></p>
              <p><em>最大失利</em><b>${U.esc(bestLoss)}</b></p>
            </div>
          </section>
          <section class="drawer-section">
            <div class="drawer-section-head"><h3>阵容</h3><span>${squadPlayers.length} 人 · FotMob</span></div>
            ${squadGroups || '<p class="squad-empty">暂无阵容数据</p>'}
          </section>
          <div class="drawer-actions">
            <button type="button" class="btn primary" data-drawer-compare="${t.i}">${inCompare ? '移出对比' : '加入对比'}</button>
            <button type="button" class="btn ghost" data-drawer-matches="${t.i}">查看该队赛果</button>
          </div>
        </div>
      </aside>`;

    document.body.classList.add('drawer-open');
    $('#drawerRoot').classList.add('open');
    C.renderSparkline($('#teamTrend'), t, lg.color);
    const drawer = $('#drawerRoot .team-drawer');
    if (drawer) drawer.focus({ preventScroll: true });

    $$('[data-close-drawer]', $('#drawerRoot')).forEach((el) => el.addEventListener('click', closeDrawer));
    const cmpBtn = $('[data-drawer-compare]', $('#drawerRoot'));
    if (cmpBtn) {
      cmpBtn.addEventListener('click', () => {
        toggleCompare(analysis, t.i);
        const nowSelected = ensureCompare(analysis).includes(t.i);
        cmpBtn.textContent = nowSelected ? '移出对比' : '加入对比';
      });
    }
    const matchesBtn = $('[data-drawer-matches]', $('#drawerRoot'));
    if (matchesBtn) {
      matchesBtn.addEventListener('click', () => {
        closeDrawer();
        state.matchTeam = String(t.i);
        state.month = 'all';
        switchTab('matches');
        renderMatches(analysis);
      });
    }
  }

  function closeDrawer() {
    if (!$('#drawerRoot').classList.contains('open')) return;
    $('#drawerRoot').classList.remove('open');
    document.body.classList.remove('drawer-open');
    window.setTimeout(() => {
      if (!$('#drawerRoot').classList.contains('open')) $('#drawerRoot').innerHTML = '';
    }, 320);
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus({ preventScroll: true });
    lastFocused = null;
  }

  /* ----------------------------------------------------------------- modal */

  function openInfo() {
    const meta = DATA.meta;
    lastFocused = document.activeElement;
    $('#modalRoot').innerHTML = `
      <div class="modal-backdrop" data-close-modal></div>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="infoTitle" tabindex="-1">
        <button type="button" class="icon-btn modal-close" data-close-modal aria-label="关闭">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
        <span class="modal-kicker">DATA NOTES</span>
        <h2 id="infoTitle">数据与指标口径</h2>
        <p class="modal-lead">本工具把 2026/27 赛季五大联赛与欧冠联赛阶段截至 ${U.esc(meta.asOf)} 的每一场比赛作为输入，在浏览器内实时计算积分、攻防、xG、状态与对比指标。</p>
        <div class="source-grid">
          <div><span>赛季</span><b>${U.esc(meta.season)}</b></div>
          <div><span>状态</span><b>${U.esc(meta.status)}</b></div>
          <div><span>球队</span><b>${meta.teamCount} 支</b></div>
          <div><span>比赛</span><b>${meta.matchCount} 场</b></div>
        </div>
        <h3>数据来源</h3>
        <p>数据来自 <a href="${U.esc(meta.sourceUrl)}" target="_blank" rel="noopener noreferrer">${U.esc(meta.source)}</a>（${U.esc(meta.license)}），生成于 ${U.esc(meta.generatedAt)}。原始数据包含比分、xG、射门、射正、角球、犯规、红黄牌等；不含控球率、传球等事件数据。所有展示指标均可由这些原始字段复核。</p>
        <p>欧冠来自 <a href="${U.esc(meta.uclSourceUrl)}" target="_blank" rel="noopener noreferrer">${U.esc(meta.uclSource)}</a>，截至 ${U.esc(meta.uclAsOf)}；${U.esc(meta.uclFormat)}。欧冠暂未接入球员榜与阵容/伤停。</p>
        <p>欧联来自 <a href="${U.esc(meta.uelSourceUrl)}" target="_blank" rel="noopener noreferrer">${U.esc(meta.uelSource)}</a>，截至 ${U.esc(meta.uelAsOf)}；${U.esc(meta.uelFormat)}。欧联暂未接入球员榜与阵容/伤停。</p>
        <p>欧协联来自 <a href="${U.esc(meta.ueclSourceUrl)}" target="_blank" rel="noopener noreferrer">${U.esc(meta.ueclSource)}</a>，截至 ${U.esc(meta.ueclAsOf)}；${U.esc(meta.ueclFormat)}。欧协联暂未接入球员榜与阵容/伤停。</p>
        <p>主教练来自 FotMob 球队页，截至 ${U.esc(meta.coachAsOf)}；含当前赛季胜平负、场均积分与胜率，共 ${meta.coachCount} 支球队。</p>
        <p>球员榜来自 <a href="${U.esc(meta.playerSourceUrl)}" target="_blank" rel="noopener noreferrer">${U.esc(meta.playerSource)}</a>，截至 ${U.esc(meta.playerAsOf)}，仅统计联赛进球/助攻前 10；球员名为中文音译并保留英文原名，球队名称已中文化。球员头像来自 FotMob，加载失败时回退为姓名缩写。</p>
        <p>球员中文名由 ${U.esc(meta.nameSource)} 机器音译生成（已译 ${meta.nameTranslatedCount} 个名字），英文原名同时保留；个别冷门姓名可能存在非标准译法。</p>
        <p>阵容与伤停来自 <a href="${U.esc(meta.squadSourceUrl)}" target="_blank" rel="noopener noreferrer">${U.esc(meta.squadSource)}</a>，截至 ${U.esc(meta.squadAsOf)}；共 ${meta.squadTeamCount} 支球队、${meta.squadPlayerCount} 名球员、${meta.injuryCount} 条伤停状态，其中 ${meta.keyInjuryCount} 名关键球员。伤停以数据源标注为准，可能未覆盖全部停赛。</p>
        <p class="fine">2026/27 赛季仍在进行中，数据截至 ${U.esc(meta.asOf)}；各队场次可能因延期或补赛而不同，积分榜为当前排名，会随比赛更新。</p>
        <h3>指标定义</h3>
        <dl class="def-list">
          <div><dt>场均积分</dt><dd>积分 ÷ 场次，衡量拿分效率。</dd></div>
          <div><dt>xG / xGA</dt><dd>预期进球 / 预期失球，数值来自比赛事件模型，用于衡量机会质量。</dd></div>
          <div><dt>xG 差值</dt><dd>xG − xGA，正值说明球队创造的机会质量高于对手。</dd></div>
          <div><dt>进球 − xG</dt><dd>实际进球减预期进球，正值代表终结效率高于模型预期。</dd></div>
          <div><dt>伤停</dt><dd>数据源标注的伤病/停赛状态；预计复出时间为数据源文本的中文转写。</dd></div>
          <div><dt>关键球员</dt><dd>队内身价前 3，或身价 ≥ 3000 万欧元（FotMob 估值）；用于标注伤停的重要性。</dd></div>
          <div><dt>主教练</dt><dd>FotMob 球队页的当前主教练；赛季战绩为联赛/联赛阶段执教数据，胜率 = 胜场 ÷ 场次。</dd></div>
          <div><dt>伤停影响</dt><dd>伤停球员身价按状态加权（伤停 1、出战存疑 0.5、恢复训练 0.25）后，占阵容总身价的比例；含全部伤停；≥25% 或关键球员 ≥3 人为“高”，≥12% 或关键球员 ≥2 人为“中”。</dd></div>
          <div><dt>零封率</dt><dd>未失球比赛 ÷ 场次。</dd></div>
          <div><dt>大 2.5 球率</dt><dd>该队参与的比赛总进球大于 2.5 的比例。</dd></div>
          <div><dt>双方进球率</dt><dd>该队参与的比赛双方都取得进球的比例。</dd></div>
          <div><dt>强强对话</dt><dd>对阵当前排名前六球队的场均积分。</dd></div>
          <div><dt>积分波动</dt><dd>单场积分（3/1/0）的标准差，越低越稳定。</dd></div>
          <div><dt>胜平负预测</dt><dd>用双方 xG/进球、失球与联赛主客场均值构造 Poisson 期望进球，再叠加伤停修正（缺阵身价占比降低本方进攻、提高对手进攻），累加比分矩阵得到主胜/平/客胜概率；样本少时向联赛均值收缩，仅供参考。</dd></div>
          <div><dt>排名规则</dt><dd>积分 &gt; 净胜球 &gt; 进球数；同分时未计入部分联赛的相互战绩细则。</dd></div>
          <div><dt>能力百分位</dt><dd>同联赛内相对位置，100 代表该项最佳；雷达图为六维百分位。</dd></div>
          <div><dt>赛程强度</dt><dd>对手当前平均积分，数值越高说明已踢赛程越硬。</dd></div>
        </dl>
        <h3>使用说明</h3>
        <ul class="modal-list">
          <li>点击联赛标签切换联赛；点击积分榜行或图表圆点查看球队详情、伤停与阵容。</li>
          <li>攻防象限右上角可在「进球 / xG」之间切换坐标指标。</li>
          <li>积分榜表头可排序，支持中文名、英文名、三字母缩写搜索。</li>
          <li>赛果页支持按月份与球队筛选；最多选择 4 支同联赛球队进行雷达图与指标对比。</li>
          <li>球员榜页展示当前联赛的射手榜与助攻榜 Top 10，球员/球队名称为英文。</li>
          <li>所有计算与图表均在本地完成，不需要联网，也不会上传任何数据。</li>
        </ul>
        <div class="modal-actions"><button type="button" class="btn primary" data-close-modal>知道了</button></div>
      </div>`;
    document.body.classList.add('modal-open');
    $('#modalRoot').classList.add('open');
    $$('[data-close-modal]', $('#modalRoot')).forEach((el) => el.addEventListener('click', closeModal));
    const modal = $('#modalRoot .modal');
    if (modal) modal.focus({ preventScroll: true });
  }

  function closeModal() {
    if (!$('#modalRoot').classList.contains('open')) return;
    $('#modalRoot').classList.remove('open');
    document.body.classList.remove('modal-open');
    window.setTimeout(() => {
      if (!$('#modalRoot').classList.contains('open')) $('#modalRoot').innerHTML = '';
    }, 200);
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus({ preventScroll: true });
    lastFocused = null;
  }

  /* ---------------------------------------------------------------- events */

  function switchLeague(id, tab) {
    if (!DATA.leagues.some((l) => l.id === id)) return;
    state.leagueId = id;
    state.query = '';
    state.month = 'latest';
    state.matchTeam = 'all';
    state.sortKey = 'pts';
    state.sortDir = 'desc';
    state.barMode = 'attack';
    if (tab) state.tab = tab;
    const search = $('#teamSearch');
    if (search) search.value = '';
    try { localStorage.setItem('five-league-current', id); } catch (e) { /* ignore */ }
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function switchTab(tab) {
    state.tab = tab;
    $$('#viewTabs .tab').forEach((btn) => {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    $$('.panel').forEach((panel) => {
      panel.hidden = panel.id !== `panel-${tab}`;
    });
    if (tab === 'compare') renderCompare(getAnalysis());
    if (tab === 'players') renderPlayers(getAnalysis());
    if (tab === 'matches') renderMatches(getAnalysis());
    if (tab === 'fixtures') renderFixtures();
    if (tab === 'leagues') renderLeagues(getAnalysis());
    if (tab === 'table') renderTable(getAnalysis());
  }

  function renderAll() {
    const analysis = getAnalysis();
    ensureCompare(analysis);
    renderLeagueTabs();
    renderLeagueHeader(analysis);
    renderKpis(analysis);
    renderOverview(analysis);
    renderTable(analysis);
    renderCompare(analysis);
    renderPlayers(analysis);
    renderMatches(analysis);
    renderFixtures();
    renderLeagues(analysis);
    switchTab(state.tab);
  }

  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function exportCsv() {
    const analysis = getAnalysis();
    const rows = filteredTeams(analysis);
    const header = ['排名', '球队', '英文名', '主教练', '场次', '胜', '平', '负', '进球', '失球', '净胜球', '积分', '场均积分', '场均进球', '场均失球', 'xG', 'xGA', 'xG差', '进球-xG', '零封率', '大2.5球率', '主场积分', '客场积分', '伤停人数', '关键伤停人数', '近5场'];
    const lines = [header.join(',')];
    for (const t of rows) {
      const injuries = t.squad?.injuries || [];
      lines.push([
        t.rank, t.name, t.en, t.coach?.nameZh || t.coach?.name || '', t.p, t.w, t.d, t.l, t.gf, t.ga, t.gd, t.pts,
        U.fmt(t.ppg, 2), U.fmt(t.gfpg, 2), U.fmt(t.gapg, 2),
        U.fmt(t.xg, 1), U.fmt(t.xga, 1), U.fmt(t.xgd, 1), U.fmt(t.finishing, 1),
        U.fmt(t.adv.csRate * 100, 1), U.fmt(t.adv.over25Rate * 100, 1),
        t.home.pts, t.away.pts, injuries.length, injuries.filter((p) => p.key).length, t.form.join(''),
      ].join(','));
    }
    const csv = '\ufeff' + lines.join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${analysis.league.name}-${DATA.meta.season.replace('/', '-')}-积分榜.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`已导出 ${rows.length} 支球队的 CSV`);
  }

  function bindEvents() {
    $('#leagueTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-league]');
      if (btn) switchLeague(btn.dataset.league);
    });

    $('#viewTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (btn) switchTab(btn.dataset.tab);
    });

    $('#brand').addEventListener('click', (e) => {
      e.preventDefault();
      switchTab('overview');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    $('#themeBtn').addEventListener('click', () => {
      setTheme(state.theme === 'dark' ? 'light' : 'dark', true);
    });

    $('#infoBtn').addEventListener('click', openInfo);

    $('#teamSearch').addEventListener('input', U.debounce((e) => {
      state.query = e.target.value;
      renderTable(getAnalysis());
    }, 100));

    $('#exportBtn').addEventListener('click', exportCsv);

    $('#barToggle').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mode]');
      if (!btn) return;
      state.barMode = btn.dataset.mode;
      C.renderBars($('#barChart'), getAnalysis(), state.barMode, openTeam);
      $$('#barToggle .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.barMode));
    });

    $('#scatterToggle').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-metric]');
      if (!btn) return;
      state.scatterMetric = btn.dataset.metric;
      C.renderScatter($('#scatterChart'), getAnalysis(), openTeam, state.scatterMetric);
      $$('#scatterToggle .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.metric === state.scatterMetric));
      const sub = $('#scatterSub');
      if (sub) sub.textContent = scatterSubText(state.scatterMetric === 'xg');
    });

    $('#standingsWrap').addEventListener('click', (e) => {
      const sortBtn = e.target.closest('[data-sort]');
      if (sortBtn) {
        const key = sortBtn.dataset.sort;
        if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else {
          state.sortKey = key;
          state.sortDir = key === 'rank' || key === 'ga' || key === 'team' ? 'asc' : 'desc';
        }
        renderTable(getAnalysis());
        return;
      }
      const cmpBtn = e.target.closest('[data-cmp]');
      if (cmpBtn) {
        e.stopPropagation();
        toggleCompare(getAnalysis(), Number(cmpBtn.dataset.cmp));
        return;
      }
      const row = e.target.closest('.team-row');
      if (row) openTeam(Number(row.dataset.team));
    });

    $('#standingsWrap').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest('.team-row');
      if (row && !e.target.closest('button')) {
        e.preventDefault();
        openTeam(Number(row.dataset.team));
      }
    });

    $('#podiumCard').addEventListener('click', (e) => {
      const row = e.target.closest('[data-team]');
      if (row) openTeam(Number(row.dataset.team));
    });
    $('#insightCard').addEventListener('click', (e) => {
      const row = e.target.closest('[data-team]');
      if (row) openTeam(Number(row.dataset.team));
    });

    $('#compareAdd').addEventListener('click', () => {
      const analysis = getAnalysis();
      const select = $('#compareSelect');
      const idx = Number(select.value);
      if (!Number.isInteger(idx) || !analysis.byIndex[idx]) return;
      const selected = ensureCompare(analysis);
      if (selected.includes(idx)) return;
      if (selected.length >= MAX_COMPARE) return toast(`最多同时对比 ${MAX_COMPARE} 支球队`);
      selected.push(idx);
      state.compareByLeague[analysis.league.id] = selected;
      renderCompare(analysis);
      syncCompareButtons(analysis);
    });

    $('#compareClear').addEventListener('click', () => {
      const analysis = getAnalysis();
      state.compareByLeague[analysis.league.id] = [];
      renderCompare(analysis);
      syncCompareButtons(analysis);
    });

    $('#compareChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove]');
      if (!btn) return;
      const analysis = getAnalysis();
      const idx = Number(btn.dataset.remove);
      const selected = ensureCompare(analysis);
      const pos = selected.indexOf(idx);
      if (pos >= 0) selected.splice(pos, 1);
      state.compareByLeague[analysis.league.id] = selected;
      renderCompare(analysis);
      syncCompareButtons(analysis);
    });

    $('#compareSelect').addEventListener('dblclick', () => $('#compareAdd').click());

    $('#predictHome').addEventListener('change', (e) => {
      const analysis = getAnalysis();
      const home = Number(e.target.value);
      const away = Number($('#predictAway').value);
      state.predictByLeague[analysis.league.id] = { home, away: home === away ? (home + 1) % analysis.teams.length : away };
      renderPrediction(analysis, analysis.teams.slice(0, 2));
    });

    $('#predictAway').addEventListener('change', (e) => {
      const analysis = getAnalysis();
      const away = Number(e.target.value);
      const home = Number($('#predictHome').value);
      state.predictByLeague[analysis.league.id] = { home: away === home ? (away + 1) % analysis.teams.length : home, away };
      renderPrediction(analysis, analysis.teams.slice(0, 2));
    });

    $('#predictSwap').addEventListener('click', () => {
      const analysis = getAnalysis();
      const home = Number($('#predictHome').value);
      const away = Number($('#predictAway').value);
      state.predictByLeague[analysis.league.id] = { home: away, away: home };
      renderPrediction(analysis, analysis.teams.slice(0, 2));
    });

    $('#fixtureFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-fixture-league]');
      if (!btn) return;
      state.fixtureLeague = btn.dataset.fixtureLeague;
      renderFixtures();
    });

    $('#monthSelect').addEventListener('change', (e) => {
      state.month = e.target.value === 'all' ? 'all' : e.target.value === 'latest' ? 'latest' : e.target.value;
      renderMatches(getAnalysis());
    });

    $('#matchTeamSelect').addEventListener('change', (e) => {
      state.matchTeam = e.target.value;
      renderMatches(getAnalysis());
    });

    $('#matchesList').addEventListener('click', (e) => {
      const team = e.target.closest('[data-team]');
      if (team) openTeam(Number(team.dataset.team));
    });

    $('#leagueCards').addEventListener('click', (e) => {
      const card = e.target.closest('[data-league]');
      if (card) switchLeague(card.dataset.league, 'overview');
    });

    $('#leagueTableWrap').addEventListener('click', (e) => {
      const row = e.target.closest('[data-league]');
      if (row) switchLeague(row.dataset.league, 'overview');
    });

    $('#leagueBarsGoals').addEventListener('click', (e) => {
      const row = e.target.closest('[data-league]');
      if (row) switchLeague(row.dataset.league, 'overview');
    });
    $('#leagueBarsStyle').addEventListener('click', (e) => {
      const row = e.target.closest('[data-league]');
      if (row) switchLeague(row.dataset.league, 'overview');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if ($('#drawerRoot').classList.contains('open')) closeDrawer();
        else if ($('#modalRoot').classList.contains('open')) closeModal();
      }
    });
  }

  function init() {
    let stored = null;
    try {
      stored = localStorage.getItem('five-league-theme');
    } catch (e) { /* ignore */ }
    setTheme(stored || 'dark', false);
    try {
      const lastLeague = localStorage.getItem('five-league-current');
      if (lastLeague && DATA.leagues.some((l) => l.id === lastLeague)) state.leagueId = lastLeague;
    } catch (e) { /* ignore */ }
    bindEvents();
    renderAll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
