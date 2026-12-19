const fs = require('fs');
const path = require('path');

global.window = global;
for (const file of ['src/data.js', 'src/util.js', 'src/analytics.js']) {
  // eslint-disable-next-line no-eval
  eval(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
}

const { FOOTBALL_DATA, Analytics } = global;
const assert = (cond, message) => {
  if (!cond) throw new Error('ASSERT FAILED: ' + message);
};

assert(FOOTBALL_DATA.meta.season === '2026/27', 'season is 2026/27');
assert(FOOTBALL_DATA.meta.complete === false, 'season is in progress');
assert(FOOTBALL_DATA.meta.teamCount === 204, '204 teams');
assert(FOOTBALL_DATA.meta.matchCount >= 780, 'at least 780 matches');
assert(FOOTBALL_DATA.meta.resultCount === FOOTBALL_DATA.meta.matchCount, 'all matches have results');
assert(FOOTBALL_DATA.meta.xgMatches >= FOOTBALL_DATA.meta.matchCount - 5, 'xG coverage');
assert(FOOTBALL_DATA.meta.playerCount === 100, '100 player leaderboard rows');
assert(FOOTBALL_DATA.meta.playerPhotoSource === 'FotMob', 'player photo source');
assert(FOOTBALL_DATA.meta.playerPhotoCount >= 95, 'player photo coverage');
assert(FOOTBALL_DATA.meta.halfTimeMatchCount === 705, 'half-time score coverage');
for (const lid of ['PL', 'PD', 'SA', 'BL1', 'FL1']) {
  const league = FOOTBALL_DATA.leagues.find((l) => l.id === lid);
  assert(league.matches.every((m) => m.length >= 9 && Number.isFinite(m[7]) && Number.isFinite(m[8])), lid + ' half-time scores');
}
for (const lid of ['UCL', 'UEL', 'UECL']) {
  const league = FOOTBALL_DATA.leagues.find((l) => l.id === lid);
  assert(league.matches.every((m) => m.length === 7), lid + ' has no half-time scores');
}
const fixtures = FOOTBALL_DATA.fixtures;
assert(fixtures && Array.isArray(fixtures.matches), 'fixtures payload');
assert(fixtures.matches.length >= 30, 'upcoming fixture count');
assert(fixtures.refreshDays === 3, 'fixture refresh interval');
assert(fixtures.nextRefresh, 'fixture next refresh date');
assert(fixtures.matches.every((m) => m.kickoff && m.date && m.time && m.league && m.homeZh && m.awayZh), 'fixture fields');
assert(fixtures.matches.every((m, i, arr) => i === 0 || Date.parse(arr[i - 1].kickoff) <= Date.parse(m.kickoff)), 'fixtures sorted by kickoff');
assert(new Set(fixtures.matches.map((m) => m.league)).size >= 4, 'fixtures across leagues');
assert(FOOTBALL_DATA.meta.squadTeamCount === 96, '96 team squads');
assert(FOOTBALL_DATA.meta.squadPlayerCount > 2000, 'squad player count');
assert(FOOTBALL_DATA.meta.injuryCount > 0, 'injury records');
assert(FOOTBALL_DATA.meta.keyInjuryCount > 0, 'key injury records');
assert(FOOTBALL_DATA.meta.injuryImpactHighCount > 0, 'injury impact analysis');
assert(FOOTBALL_DATA.meta.nameTranslatedCount >= 2500, 'Chinese player names');
assert(FOOTBALL_DATA.meta.coachCount >= 100, 'coach data');
assert(FOOTBALL_DATA.meta.coachAsOf, 'coach snapshot date');
assert(FOOTBALL_DATA.meta.uclTeamCount === 36, '36 Champions League teams');
assert(FOOTBALL_DATA.meta.uclMatchCount >= 90, 'at least 90 Champions League matches');
assert(FOOTBALL_DATA.meta.uelTeamCount === 36, '36 Europa League teams');
assert(FOOTBALL_DATA.meta.uelMatchCount >= 90, 'at least 90 Europa League matches');
assert(FOOTBALL_DATA.meta.ueclTeamCount === 36, '36 Conference League teams');
assert(FOOTBALL_DATA.meta.ueclMatchCount >= 72, 'at least 72 Conference League matches');
assert(FOOTBALL_DATA.leagues.length === 8, 'eight competitions');

for (const league of FOOTBALL_DATA.leagues) {
  const a = Analytics.analyzeLeague(league);
  const s = a.summary;
  console.log(league.name, '| leader:', s.champion.name, s.champion.pts, '| matches:', s.matchCount, '| goals:', s.goals, '| xG:', s.totalXg.toFixed(1));

  assert(s.champion && s.champion.pts > 0, league.id + ' leader');
assert(s.matchCount >= 70 && s.matchCount <= 170, league.id + ' match count');
  assert(s.missingCount === 0, league.id + ' no missing results');
  assert(s.hasXg === true, league.id + ' complete xG coverage');
  assert(s.avgXg > 0, league.id + ' avg xG');

  const n = league.teams.length;
  assert(a.teams.length === n, league.id + ' team count');
  assert(a.teams.some((t) => t.coach && t.coach.name), league.id + ' coach data');
  assert(a.teams.every((t) => t.p >= 1), league.id + ' every team played');
  const playedCounts = a.teams.map((t) => t.p);
assert(Math.min(...playedCounts) >= 4 && Math.max(...playedCounts) <= 17, league.id + ' played range');
  assert(a.teams.reduce((sum, t) => sum + t.gf, 0) === a.teams.reduce((sum, t) => sum + t.ga, 0), league.id + ' goals balance');
  assert(a.teams.reduce((sum, t) => sum + t.w, 0) === a.teams.reduce((sum, t) => sum + t.l, 0), league.id + ' wins/losses balance');
  assert(a.teams.every((t) => t.pts === t.w * 3 + t.d), league.id + ' points formula');
  assert(a.teams.every((t, i) => t.rank === i + 1), league.id + ' ranks');
  assert(a.teams.every((t) => t.home.p + t.away.p === t.p), league.id + ' home/away split');
  assert(a.teams.every((t) => t.home.gf + t.away.gf === t.gf), league.id + ' home/away goals');
  assert(a.teams.every((t) => t.trend.length === t.p), league.id + ' trend length');
  assert(a.teams.every((t) => t.form.length === Math.min(5, t.p)), league.id + ' form length');
  assert(a.teams.every((t) => t.xgn === t.p && Number.isFinite(t.xg) && t.xg > 0), league.id + ' per-team xG coverage');
  assert(a.teams.every((t) => Math.abs(t.xgd - (t.xg - t.xga)) < 1e-9), league.id + ' xG difference');
  assert(a.teams.every((t) => Math.abs(t.finishing - (t.gf - t.xg)) < 1e-9), league.id + ' finishing');
  assert(a.teams.every((t) => t.radar.attack >= 0 && t.radar.attack <= 100), league.id + ' radar');
  assert(a.teams.every((t) => Number.isFinite(t.adv.avgOppPts)), league.id + ' schedule strength');
  assert(a.teams.every((t) => Number.isFinite(t.adv.volatility)), league.id + ' volatility');
  assert(a.tableMetrics.some((m) => m.key === 'xgpg'), league.id + ' xG metrics');
  if (league.hasSquads !== false) {
    assert(league.players && league.players.goals.length === 10, league.id + ' 10 scorers');
    assert(league.players && league.players.assists.length === 10, league.id + ' 10 assisters');
    assert(league.players.goals.every((p) => p.name && p.apps > 0 && p.value > 0), league.id + ' scorer fields');
    assert(league.players.assists.every((p) => p.name && p.apps > 0 && p.value > 0), league.id + ' assist fields');
    assert(league.players.goals.every((p) => p.nameZh), league.id + ' Chinese scorer names');
assert(league.players.assists.every((p) => p.nameZh), league.id + ' Chinese assist names');
assert(league.players.goals.filter((p) => p.photo && p.photo.startsWith('https://images.fotmob.com/')).length >= 9, league.id + ' scorer photos');
assert(league.players.assists.filter((p) => p.photo && p.photo.startsWith('https://images.fotmob.com/')).length >= 9, league.id + ' assist photos');
    assert(league.teams.every((t) => t.squad.players.every((p) => p.nameZh)), league.id + ' Chinese squad names');
    assert(league.teams.every((t) => t.squad && t.squad.players.length >= 18), league.id + ' squads');
    assert(league.teams.every((t) => Array.isArray(t.squad.injuries)), league.id + ' injury arrays');
    assert(league.teams.every((t) => t.squad.players.some((p) => p.position === 'GK')), league.id + ' goalkeepers');
    assert(league.teams.every((t) => typeof t.squad.keyInjuries === 'number'), league.id + ' key injury counts');
    assert(league.teams.every((t) => t.squad.injuryImpact && t.squad.injuryImpact.pct >= 0), league.id + ' injury impact');
  }

  const homeGoals = a.teams.reduce((sum, t) => sum + t.home.gf, 0);
  const awayGoals = a.teams.reduce((sum, t) => sum + t.away.gf, 0);
  assert(homeGoals + awayGoals === s.goals, league.id + ' league goal split');

  console.log('   home win %', (s.homeWinRate * 100).toFixed(1), '| draw %', (s.drawRate * 100).toFixed(1), '| over2.5 %', (s.over25Rate * 100).toFixed(1), '| latest', s.latestDate);
}

const ucl = FOOTBALL_DATA.leagues.find((l) => l.id === 'UCL');
assert(ucl, 'UCL present');
const ua = Analytics.analyzeLeague(ucl);
assert(ucl.format === 'ucl' && ucl.hasSquads === false, 'UCL format');
assert(ucl.teams.length === 36 && ucl.matches.length >= 90, 'UCL shape');
assert(ua.summary.zones.map((z) => z.tier).join(',') === 'ucl,euro,rel', 'UCL zones');
assert(ua.teams.slice(0, 8).every((t) => t.tier === 'ucl'), 'UCL top 8');
assert(ua.teams.slice(8, 24).every((t) => t.tier === 'euro'), 'UCL playoff');
assert(ua.teams.slice(24).every((t) => t.tier === 'rel'), 'UCL eliminated');
assert(ua.teams.every((t) => t.p >= 5 && t.p <= 8), 'UCL 5–8 matches each');
assert(ua.teams.every((t) => Number.isFinite(t.xg)), 'UCL xG totals');

const uel = FOOTBALL_DATA.leagues.find((l) => l.id === 'UEL');
assert(uel, 'UEL present');
const ue = Analytics.analyzeLeague(uel);
assert(uel.format === 'ucl' && uel.hasSquads === false, 'UEL format');
assert(uel.teams.length === 36 && uel.matches.length >= 90, 'UEL shape');
assert(ue.summary.zones.map((z) => z.tier).join(',') === 'euro,ucl,rel', 'UEL zones');
assert(ue.teams.slice(0, 8).every((t) => t.tier === 'euro'), 'UEL top 8');
assert(ue.teams.slice(8, 24).every((t) => t.tier === 'ucl'), 'UEL playoff');
assert(ue.teams.slice(24).every((t) => t.tier === 'rel'), 'UEL eliminated');
assert(ue.teams.every((t) => t.p >= 5 && t.p <= 8), 'UEL 5–8 matches each');

const uecl = FOOTBALL_DATA.leagues.find((l) => l.id === 'UECL');
assert(uecl, 'UECL present');
const uc = Analytics.analyzeLeague(uecl);
assert(uecl.format === 'ucl' && uecl.hasSquads === false, 'UECL format');
assert(uecl.teams.length === 36 && uecl.matches.length >= 72, 'UECL shape');
assert(uc.summary.zones.map((z) => z.tier).join(',') === 'euro,ucl,rel', 'UECL zones');
assert(uc.teams.slice(0, 8).every((t) => t.tier === 'euro'), 'UECL top 8');
assert(uc.teams.slice(8, 24).every((t) => t.tier === 'ucl'), 'UECL playoff');
assert(uc.teams.slice(24).every((t) => t.tier === 'rel'), 'UECL eliminated');
assert(uc.teams.every((t) => t.p >= 4 && t.p <= 6), 'UECL 4–6 matches each');
assert(uc.teams.every((t) => Number.isFinite(t.xg)), 'UECL xG totals');
assert(ue.teams.every((t) => Number.isFinite(t.xg)), 'UEL xG totals');

const pl = Analytics.analyzeLeague(FOOTBALL_DATA.leagues[0]);
assert(pl.teams[0].tier === 'ucl', 'leader tier');
assert(pl.teams[pl.teams.length - 1].tier === 'rel', 'bottom tier');
assert(pl.summary.months.length >= 3, 'month filters');
const model = Analytics.predictMatch(pl, 0, pl.teams.length - 1);
assert(Math.abs(model.homeWin + model.draw + model.awayWin - 100) < 0.001, 'prediction sums to 100');
assert(model.lambdaHome > 0 && model.lambdaAway > 0, 'prediction lambdas');
assert(model.homeWin > model.awayWin, 'leader favoured at home');
assert(model.totalGroups.length === 6, 'six total-goal groups');
assert(Math.abs(model.totalGroups.reduce((sum, g) => sum + g.p, 0) - 100) < 0.001, 'total-goal groups sum to 100');
assert(model.topScores.length === 6, 'top six scorelines');
assert(model.topScores.every((s) => s.p > 0 && s.home >= 0 && s.away >= 0), 'scoreline probabilities');
assert(model.topScores.every((s, i, arr) => i === 0 || arr[i - 1].p >= s.p), 'scorelines sorted by probability');
assert(Math.abs(model.expectedTotal - (model.lambdaHome + model.lambdaAway)) < 0.001, 'expected total goals');
assert(Math.abs(model.over25 - model.totalGroups.slice(3).reduce((sum, g) => sum + g.p, 0)) < 0.001, 'over 2.5 matches total distribution');
assert(model.btts > 0 && model.btts < 100, 'both-teams-to-score probability');
assert(model.htft && model.htft.grid.length === 3, 'half-time/full-time matrix');
assert(model.htft.grid.every((row) => row.length === 3), 'nine HT/FT cells');
assert(model.htft.grid.flat().every((c) => c.p > 0 && c.label.length === 2), 'HT/FT labels and probabilities');
assert(Math.abs(model.htft.grid.flat().reduce((sum, c) => sum + c.p, 0) - 100) < 0.001, 'HT/FT sums to 100');
assert(model.htft.top.length === 9 && model.htft.top[0].p >= model.htft.top[8].p, 'HT/FT sorted outcomes');
assert(pl.summary.hasHalfTime && pl.summary.halfTimeMatches === pl.matches.length, 'league half-time aggregation');
const uclModel = Analytics.predictMatch(ua, 0, 1);
assert(Math.abs(uclModel.homeWin + uclModel.draw + uclModel.awayWin - 100) < 0.001, 'UCL prediction sums to 100');
assert(uclModel.htft === null, 'UCL has no half-time prediction');

console.log('\nAll analytics assertions passed.');
