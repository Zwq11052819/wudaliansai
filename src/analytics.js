/* Pure analytics engine: everything is derived from raw match results. */
(function (global) {
  'use strict';

  const RADAR_AXES = [
    { key: 'attack', label: '进攻', desc: '场均进球', unit: '球/场', digits: 2, invert: false, get: (t) => t.gfpg },
    { key: 'defense', label: '防守', desc: '场均失球（越少越好）', unit: '球/场', digits: 2, invert: true, get: (t) => t.gapg },
    { key: 'diff', label: '净胜', desc: '场均净胜球', unit: '球/场', digits: 2, invert: false, get: (t) => t.gdpg },
    { key: 'home', label: '主场', desc: '主场场均积分', unit: '分/场', digits: 2, invert: false, get: (t) => t.homePpg },
    { key: 'stability', label: '稳定', desc: '单场积分波动（越低越稳）', unit: '', digits: 2, invert: true, get: (t) => t.adv.volatility },
    { key: 'big', label: '硬仗', desc: '对阵当前前六的场均积分', unit: '分/场', digits: 2, invert: false, get: (t) => t.adv.vsTop6.ppg },
  ];

  const TABLE_METRICS = [
    { key: 'rank', label: '排名', digits: 0, invert: true, get: (t) => t.rank },
    { key: 'pts', label: '积分', digits: 0, invert: false, get: (t) => t.pts },
    { key: 'ppg', label: '场均积分', digits: 2, invert: false, get: (t) => t.ppg },
    { key: 'gf', label: '进球', digits: 0, invert: false, get: (t) => t.gf },
    { key: 'gfpg', label: '场均进球', digits: 2, invert: false, get: (t) => t.gfpg },
    { key: 'ga', label: '失球', digits: 0, invert: true, get: (t) => t.ga },
    { key: 'gapg', label: '场均失球', digits: 2, invert: true, get: (t) => t.gapg },
    { key: 'gd', label: '净胜球', digits: 0, invert: false, get: (t) => t.gd },
    { key: 'xgpg', label: '场均 xG', digits: 2, invert: false, get: (t) => t.xgpg },
    { key: 'xgapg', label: '场均 xGA', digits: 2, invert: true, get: (t) => t.xgapg },
    { key: 'xgd', label: 'xG 差值', digits: 1, invert: false, get: (t) => t.xgd },
    { key: 'csRate', label: '零封率', digits: 1, percent: true, invert: false, get: (t) => t.adv.csRate },
    { key: 'over25Rate', label: '大 2.5 球率', digits: 1, percent: true, invert: false, get: (t) => t.adv.over25Rate },
    { key: 'homePpg', label: '主场场均积分', digits: 2, invert: false, get: (t) => t.homePpg },
    { key: 'awayPpg', label: '客场场均积分', digits: 2, invert: false, get: (t) => t.awayPpg },
    { key: 'bigPpg', label: '强强对话场均积分', digits: 2, invert: false, get: (t) => t.adv.vsTop6.ppg },
    { key: 'formPts', label: '近 5 场积分', digits: 0, invert: false, get: (t) => t.formPts },
    { key: 'volatility', label: '积分波动', digits: 2, invert: true, get: (t) => t.adv.volatility },
  ];

  const isNum = (v) => typeof v === 'number' && isFinite(v);

  function mean(values) {
    if (!values.length) return 0;
    return values.reduce((s, v) => s + v, 0) / values.length;
  }

  function std(values) {
    if (values.length < 2) return 0;
    const m = mean(values);
    return Math.sqrt(mean(values.map((v) => (v - m) * (v - m))));
  }

  /** Percentile (0-100) of v inside values. Ties get the mid-rank. */
  function percentile(values, v, higherIsBetter = true) {
    const n = values.length;
    if (n <= 1) return 50;
    const below = values.reduce((s, x) => s + (x < v ? 1 : 0), 0);
    const equal = values.reduce((s, x) => s + (x === v ? 1 : 0), 0);
    let p = ((below + (equal - 1) / 2) / (n - 1)) * 100;
    if (!higherIsBetter) p = 100 - p;
    return Math.max(0, Math.min(100, p));
  }

  function longestStreak(matches, predicate) {
    let best = 0;
    let current = 0;
    for (const m of matches) {
      if (predicate(m)) {
        current += 1;
        if (current > best) best = current;
      } else {
        current = 0;
      }
    }
    return best;
  }

  function pointsOf(res) {
    return res === 'W' ? 3 : res === 'D' ? 1 : 0;
  }

  function analyzeLeague(league) {
    const teams = league.teams.map((team, i) => ({
      ...team,
      i,
      p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, gd: 0,
      xg: 0, xga: 0, xgn: 0, xgpg: 0, xgapg: 0, xgd: 0, xgdpg: 0,
      finishing: 0, xgaDiff: 0,
      home: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 },
      away: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 },
      matches: [],
      form: [],
      formPts: 0,
      trend: [],
      gfpg: 0, gapg: 0, gdpg: 0, ppg: 0, homePpg: 0, awayPpg: 0,
    }));

    const played = [];

    for (const [date, hi, ai, hg, ag, hxg, axg, hthg, htag] of league.matches) {
      if (!isNum(hg) || !isNum(ag)) continue;
      const H = teams[hi];
      const A = teams[ai];
      const hasXg = isNum(hxg) && isNum(axg);
      const hasHt = isNum(hthg) && isNum(htag);
      played.push({ date, h: hi, a: ai, hg, ag, hxg, axg, hthg: hasHt ? hthg : null, htag: hasHt ? htag : null });

      H.p += 1; A.p += 1;
      H.gf += hg; H.ga += ag;
      A.gf += ag; A.ga += hg;

      if (hasXg) {
        H.xg += hxg; H.xga += axg; H.xgn += 1;
        A.xg += axg; A.xga += hxg; A.xgn += 1;
      }

      if (hg > ag) {
        H.w += 1; A.l += 1; H.pts += 3;
      } else if (hg < ag) {
        A.w += 1; H.l += 1; A.pts += 3;
      } else {
        H.d += 1; A.d += 1; H.pts += 1; A.pts += 1;
      }

      const hs = H.home;
      const as = A.away;
      hs.p += 1; as.p += 1;
      hs.gf += hg; hs.ga += ag;
      as.gf += ag; as.ga += hg;
      if (hg > ag) {
        hs.w += 1; as.l += 1; hs.pts += 3;
      } else if (hg < ag) {
        as.w += 1; hs.l += 1; as.pts += 3;
      } else {
        hs.d += 1; as.d += 1; hs.pts += 1; as.pts += 1;
      }

      H.matches.push({
        opp: ai, venue: 'H', gf: hg, ga: ag, xg: hxg, xga: axg,
        hthg: hasHt ? hthg : null, htag: hasHt ? htag : null,
        res: hg > ag ? 'W' : hg < ag ? 'L' : 'D', date,
      });
      A.matches.push({
        opp: hi, venue: 'A', gf: ag, ga: hg, xg: axg, xga: hxg,
        hthg: hasHt ? htag : null, htag: hasHt ? hthg : null,
        res: ag > hg ? 'W' : ag < hg ? 'L' : 'D', date,
      });
    }

    for (const t of teams) {
      t.matches.sort((x, y) => String(x.date).localeCompare(String(y.date)));
    }

    const ranked = teams.slice().sort((a, b) =>
      b.pts - a.pts ||
      (b.gf - b.ga) - (a.gf - a.ga) ||
      b.gf - a.gf ||
      a.name.localeCompare(b.name, 'zh-Hans-CN')
    );

    ranked.forEach((t, idx) => {
      t.rank = idx + 1;
      t.gd = t.gf - t.ga;
      t.gfpg = t.p ? t.gf / t.p : 0;
      t.gapg = t.p ? t.ga / t.p : 0;
      t.gdpg = t.p ? t.gd / t.p : 0;
      t.ppg = t.p ? t.pts / t.p : 0;
      t.homePpg = t.home.p ? t.home.pts / t.home.p : 0;
      t.awayPpg = t.away.p ? t.away.pts / t.away.p : 0;
      t.xgpg = t.xgn ? t.xg / t.xgn : 0;
      t.xgapg = t.xgn ? t.xga / t.xgn : 0;
      t.xgd = t.xg - t.xga;
      t.xgdpg = t.xgn ? t.xgd / t.xgn : 0;
      t.finishing = t.xgn ? t.gf - t.xg : 0;
      t.xgaDiff = t.xgn ? t.ga - t.xga : 0;
    });

    const top6 = ranked.slice(0, 6).map((t) => t.i);
    const bottom6 = ranked.slice(-6).map((t) => t.i);
    const top6Set = new Set(top6);
    const bottom6Set = new Set(bottom6);

    function versus(t, indexSet) {
      const sel = t.matches.filter((m) => indexSet.has(m.opp));
      const w = sel.filter((m) => m.res === 'W').length;
      const d = sel.filter((m) => m.res === 'D').length;
      const l = sel.filter((m) => m.res === 'L').length;
      const gf = sel.reduce((s, m) => s + m.gf, 0);
      const ga = sel.reduce((s, m) => s + m.ga, 0);
      const pts = w * 3 + d;
      return { p: sel.length, w, d, l, gf, ga, pts, ppg: sel.length ? pts / sel.length : 0 };
    }

    for (const t of ranked) {
      let cleanSheets = 0;
      let failedToScore = 0;
      let over25 = 0;
      let btts = 0;
      let oppPtsSum = 0;
      let maxWin = null;
      let maxLoss = null;
      const ptsSeq = [];
      let running = 0;

      for (const m of t.matches) {
        if (m.ga === 0) cleanSheets += 1;
        if (m.gf === 0) failedToScore += 1;
        if (m.gf + m.ga > 2.5) over25 += 1;
        if (m.gf > 0 && m.ga > 0) btts += 1;

        const got = pointsOf(m.res);
        running += got;
        ptsSeq.push(running);

        const margin = m.gf - m.ga;
        if (margin > 0) {
          if (!maxWin || margin > maxWin.margin || (margin === maxWin.margin && m.gf > maxWin.gf)) {
            maxWin = { ...m, margin };
          }
        } else if (margin < 0) {
          if (!maxLoss || -margin > maxLoss.margin || (-margin === maxLoss.margin && m.ga > maxLoss.ga)) {
            maxLoss = { ...m, margin: -margin };
          }
        }

        oppPtsSum += ranked.find((x) => x.i === m.opp)?.pts || 0;
      }

      const formMatches = t.matches.slice(-5);
      t.form = formMatches.map((m) => m.res);
      t.formPts = formMatches.reduce((s, m) => s + pointsOf(m.res), 0);
      t.trend = ptsSeq;

      t.adv = {
        cleanSheets,
        failedToScore,
        over25,
        btts,
        csRate: t.p ? cleanSheets / t.p : 0,
        ftsRate: t.p ? failedToScore / t.p : 0,
        over25Rate: t.p ? over25 / t.p : 0,
        bttsRate: t.p ? btts / t.p : 0,
        vsTop6: versus(t, top6Set),
        vsBottom6: versus(t, bottom6Set),
        maxWin,
        maxLoss,
        avgOppPts: t.p ? oppPtsSum / t.p : 0,
        volatility: std(t.matches.map((m) => pointsOf(m.res))),
        winStreak: longestStreak(t.matches, (m) => m.res === 'W'),
        unbeatenStreak: longestStreak(t.matches, (m) => m.res !== 'L'),
        scoringStreak: longestStreak(t.matches, (m) => m.gf > 0),
      };
    }

    // League-level aggregates (from actual results).
    let goals = 0;
    let homeWins = 0;
    let draws = 0;
    let awayWins = 0;
    let over25 = 0;
    let btts = 0;
    let totalXg = 0;
    let xgMatches = 0;
    let homeGoals = 0;
    let awayGoals = 0;
    let htMatches = 0;
    let htHomeGoals = 0;
    let htAwayGoals = 0;
    let biggestWin = null;
    let highestScoring = null;
    let latestDate = '';
    let firstDate = '';

    for (const m of played) {
      goals += m.hg + m.ag;
      homeGoals += m.hg;
      awayGoals += m.ag;
      if (isNum(m.hthg) && isNum(m.htag)) {
        htMatches += 1;
        htHomeGoals += m.hthg;
        htAwayGoals += m.htag;
      }
      if (m.hg > m.ag) homeWins += 1;
      else if (m.hg < m.ag) awayWins += 1;
      else draws += 1;
      if (m.hg + m.ag > 2.5) over25 += 1;
      if (m.hg > 0 && m.ag > 0) btts += 1;
      if (isNum(m.hxg) && isNum(m.axg)) {
        totalXg += m.hxg + m.axg;
        xgMatches += 1;
      }
      if (!firstDate || m.date < firstDate) firstDate = m.date;
      if (!latestDate || m.date > latestDate) latestDate = m.date;

      const margin = Math.abs(m.hg - m.ag);
      if (!biggestWin || margin > biggestWin.margin || (margin === biggestWin.margin && m.hg + m.ag > biggestWin.hg + biggestWin.ag)) {
        biggestWin = { ...m, margin };
      }
      if (!highestScoring || m.hg + m.ag > highestScoring.hg + highestScoring.ag) {
        highestScoring = { ...m };
      }
    }

    const totalMatches = played.length;
    const totalTeamMatches = totalMatches * 2;
    const cleanSheets = ranked.reduce((s, t) => s + t.adv.cleanSheets, 0);
    const months = Array.from(new Set(played.map((m) => String(m.date).slice(0, 7)))).sort().reverse();
    const zones = Array.isArray(league.zones) && league.zones.length
      ? league.zones
      : [
          { tier: 'ucl', from: 1, to: 4, short: '前四', label: '欧冠区' },
          { tier: 'euro', from: 5, to: 6, short: '5–6', label: '欧战区' },
          { tier: 'rel', from: Math.max(7, ranked.length - 2), to: ranked.length, short: '末 3', label: '降级区' },
        ];
    const tierFor = (rank) => {
      const zone = zones.find((z) => rank >= z.from && rank <= z.to);
      return zone ? zone.tier : 'mid';
    };
    const summary = {
      teamCount: ranked.length,
      matchCount: totalMatches,
      fixtureCount: league.matches.length,
      missingCount: league.matches.length - totalMatches,
      firstDate,
      latestDate,
      months,
      goals,
      avgGoals: totalMatches ? goals / totalMatches : 0,
      homeWins,
      draws,
      awayWins,
      homeWinRate: totalMatches ? homeWins / totalMatches : 0,
      drawRate: totalMatches ? draws / totalMatches : 0,
      awayWinRate: totalMatches ? awayWins / totalMatches : 0,
      homeGoalAvg: totalMatches ? played.reduce((s, m) => s + m.hg, 0) / totalMatches : 0,
      awayGoalAvg: totalMatches ? played.reduce((s, m) => s + m.ag, 0) / totalMatches : 0,
      over25,
      over25Rate: totalMatches ? over25 / totalMatches : 0,
      halfTimeMatches: htMatches,
      hasHalfTime: htMatches > 0,
      htGoalShare: htMatches && goals ? (htHomeGoals + htAwayGoals) / goals : 0,
      htHomeShare: htMatches && homeGoals ? htHomeGoals / homeGoals : 0,
      htAwayShare: htMatches && awayGoals ? htAwayGoals / awayGoals : 0,
      btts,
      bttsRate: totalMatches ? btts / totalMatches : 0,
      cleanSheets,
      cleanSheetRate: totalTeamMatches ? cleanSheets / totalTeamMatches : 0,
      totalXg,
      xgMatches,
      hasXg: xgMatches > 0 && xgMatches === totalMatches,
      avgXg: xgMatches ? totalXg / xgMatches : null,
      avgXgPerTeam: xgMatches ? totalXg / (xgMatches * 2) : null,
      biggestWin,
      highestScoring,
      champion: ranked[0],
      top4AvgPts: mean(ranked.slice(0, 4).map((t) => t.pts)),
      topZoneAvgPts: mean(ranked.slice(0, (zones[0] && zones[0].to) || 4).map((t) => t.pts)),
      bottom3AvgPts: mean(ranked.slice(-3).map((t) => t.pts)),
      pointsGap: ranked[0].pts - ranked[ranked.length - 1].pts,
      homeAdvantage: totalMatches ? (homeWins - awayWins) / totalMatches : 0,
      zones,
    };

    // Percentile scores for radar axes.
    const axisValues = {};
    for (const axis of RADAR_AXES) axisValues[axis.key] = ranked.map((t) => axis.get(t));

    for (const t of ranked) {
      t.radar = {};
      t.radarRaw = {};
      for (const axis of RADAR_AXES) {
        const value = axis.get(t);
        t.radarRaw[axis.key] = value;
        t.radar[axis.key] = percentile(axisValues[axis.key], value, !axis.invert);
      }
      t.tier = tierFor(t.rank);
    }

    return {
      league,
      teams: ranked,
      byIndex: teams,
      matches: played,
      summary,
      top6,
      bottom6,
      radarAxes: RADAR_AXES,
      tableMetrics: TABLE_METRICS,
    };
  }

  /** Poisson goal model for a hypothetical home/away match. */
  // Half-time/full-time matrix: split the full-match Poisson rates into two
  // independent halves. The first-half share is league-specific and computed
  // from the five domestic leagues' HT goals (home and away separately).
  function buildHtft(summary, lambdaHome, lambdaAway) {
    if (!summary || !summary.hasHalfTime) return null;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const shareHome = clamp(summary.htHomeShare || summary.htGoalShare || 0.4375, 0.3, 0.6);
    const shareAway = clamp(summary.htAwayShare || summary.htGoalShare || 0.4375, 0.3, 0.6);
    const lh1 = lambdaHome * shareHome;
    const la1 = lambdaAway * shareAway;
    const lh2 = Math.max(0, lambdaHome - lh1);
    const la2 = Math.max(0, lambdaAway - la1);
    const MAX_HALF = 8;

    const poisson = (k, lambda) => {
      let p = Math.exp(-lambda);
      for (let i = 1; i <= k; i += 1) p *= lambda / i;
      return p;
    };
    const first = [];
    const second = [];
    for (let i = 0; i <= MAX_HALF; i += 1) {
      first.push([]);
      second.push([]);
      for (let j = 0; j <= MAX_HALF; j += 1) {
        first[i].push(poisson(i, lh1) * poisson(j, la1));
        second[i].push(poisson(i, lh2) * poisson(j, la2));
      }
    }

    const cells = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const result = (h, a) => (h > a ? 0 : h === a ? 1 : 2);
    for (let i = 0; i <= MAX_HALF; i += 1) {
      for (let j = 0; j <= MAX_HALF; j += 1) {
        const p1 = first[i][j];
        if (p1 < 1e-10) continue;
        const ht = result(i, j);
        for (let k = 0; k <= MAX_HALF; k += 1) {
          for (let l = 0; l <= MAX_HALF; l += 1) {
            const p2 = second[k][l];
            if (p2 < 1e-10) continue;
            cells[ht][result(i + k, j + l)] += p1 * p2;
          }
        }
      }
    }
    const total = cells.reduce((sum, row) => sum + row.reduce((s, v) => s + v, 0), 0) || 1;
    const labels = [['胜胜', '胜平', '胜负'], ['平胜', '平平', '平负'], ['负胜', '负平', '负负']];
    const keys = [['HH', 'HD', 'HA'], ['DH', 'DD', 'DA'], ['AH', 'AD', 'AA']];
    const grid = cells.map((row, i) => row.map((p, j) => ({
      key: keys[i][j],
      label: labels[i][j],
      p: (p / total) * 100,
    })));
    const top = grid.reduce((all, row) => all.concat(row), []).sort((a, b) => b.p - a.p);
    return {
      grid,
      top,
      shareHome,
      shareAway,
      lambdaHomeHT: lh1,
      lambdaAwayHT: la1,
      lambdaHome2H: lh2,
      lambdaAway2H: la2,
      model: '半场/全场进球拆分 · 联赛半场占比',
    };
  }

  function predictMatch(analysis, homeIdx, awayIdx) {
    const home = analysis.byIndex[homeIdx];
    const away = analysis.byIndex[awayIdx];
    const summary = analysis.summary;
    const avg = summary.avgGoals ? summary.avgGoals / 2 : 1.35;
    const sample = (home.p || 0) + (away.p || 0);
    // Small samples get shrunk toward the league average; UCL's 5 games
    // should not produce more extreme predictions than a 14-game sample.
    const shrink = sample / (sample + 10);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    function factors(team) {
      const xgpg = team.xgn ? team.xgpg : team.gfpg;
      const xgapg = team.xgn ? team.xgapg : team.gapg;
      const attack = (0.65 * xgpg + 0.35 * team.gfpg) / avg;
      const defense = (0.65 * xgapg + 0.35 * team.gapg) / avg;
      return {
        attack: 1 + (attack - 1) * shrink,
        defense: 1 + (defense - 1) * shrink,
      };
    }

    const h = factors(home);
    const a = factors(away);
    const homeFactor = clamp((summary.homeGoalAvg || avg) / avg, 0.7, 1.4);
    const awayFactor = clamp((summary.awayGoalAvg || avg) / avg, 0.7, 1.4);
    const baseLambdaHome = clamp(avg * h.attack * a.defense * homeFactor, 0.25, 4.2);
    const baseLambdaAway = clamp(avg * a.attack * h.defense * awayFactor, 0.25, 4.2);

    // Injury adjustment: missing squad value reduces a team's own attack and
    // increases the opponent's expected goals. Capped at 25% of squad value.
    const injuryFor = (team) => {
      const impact = team.squad && team.squad.injuryImpact;
      const pct = impact ? Number(impact.pct) || 0 : 0;
      const alpha = Math.min(Math.max(pct, 0), 25) * 0.004;
      return {
        pct: impact ? pct : 0,
        level: impact ? impact.level : null,
        label: impact ? impact.label : '',
        alpha,
        attack: 1 - alpha,
        defense: 1 + alpha,
      };
    };
    const homeInjury = injuryFor(home);
    const awayInjury = injuryFor(away);
    const lambdaHome = clamp(baseLambdaHome * homeInjury.attack * awayInjury.defense, 0.25, 4.2);
    const lambdaAway = clamp(baseLambdaAway * awayInjury.attack * homeInjury.defense, 0.25, 4.2);

    function poisson(k, lambda) {
      let p = Math.exp(-lambda);
      for (let i = 1; i <= k; i += 1) p *= lambda / i;
      return p;
    }

    let pHome = 0;
    let pDraw = 0;
    let pAway = 0;
    const MAX_GOALS = 12;
    const totalDist = new Array(MAX_GOALS * 2 + 1).fill(0);
    const scorelines = [];
    for (let i = 0; i <= MAX_GOALS; i += 1) {
      const pi = poisson(i, lambdaHome);
      for (let j = 0; j <= MAX_GOALS; j += 1) {
        const p = pi * poisson(j, lambdaAway);
        totalDist[i + j] += p;
        scorelines.push({ home: i, away: j, p });
        if (i > j) pHome += p;
        else if (i === j) pDraw += p;
        else pAway += p;
      }
    }
    const total = pHome + pDraw + pAway || 1;
    const pct = (p) => (p / total) * 100;
    const totalGroups = [
      { label: '0 球', p: pct(totalDist[0]) },
      { label: '1 球', p: pct(totalDist[1]) },
      { label: '2 球', p: pct(totalDist[2]) },
      { label: '3 球', p: pct(totalDist[3]) },
      { label: '4 球', p: pct(totalDist[4]) },
      { label: '5+ 球', p: pct(totalDist.slice(5).reduce((sum, v) => sum + v, 0)) },
    ];
    const topScores = scorelines
      .slice()
      .sort((a, b) => b.p - a.p)
      .slice(0, 6)
      .map((s) => ({ home: s.home, away: s.away, p: pct(s.p) }));
    const over25 = pct(totalDist.slice(3).reduce((sum, v) => sum + v, 0));
    const btts = pct(scorelines.filter((s) => s.home > 0 && s.away > 0).reduce((sum, s) => sum + s.p, 0));
    const htft = buildHtft(summary, lambdaHome, lambdaAway);
    return {
      homeWin: (pHome / total) * 100,
      draw: (pDraw / total) * 100,
      awayWin: (pAway / total) * 100,
      lambdaHome,
      lambdaAway,
      expectedTotal: lambdaHome + lambdaAway,
      totalGroups,
      topScores,
      over25,
      btts,
      homeTeam: home.name,
      awayTeam: away.name,
      sample: { home: home.p || 0, away: away.p || 0 },
      injury: { home: homeInjury, away: awayInjury },
      baseLambdaHome,
      baseLambdaAway,
      htft,
      model: 'Poisson · xG/进球 65/35 · 向联赛均值收缩 · 伤停修正',
    };
  }

  global.Analytics = { analyzeLeague, predictMatch, percentile, mean, std, RADAR_AXES, TABLE_METRICS };
})(window);
