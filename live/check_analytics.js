/* check_analytics.js —— 用真实数据跑一遍页面里的纯计算引擎，确认拆分后的 data.js 结构没变
 * 用法: node live/check_analytics.js live/out/data.js live/out/index.html
 */
const fs = require('fs');
const vm = require('vm');

const dataPath = process.argv[2] || 'live/out/data.js';
const pagePath = process.argv[3] || 'live/out/index.html';

const sandbox = { window: {}, console };
sandbox.window.window = sandbox.window;
const ctx = vm.createContext(sandbox);

// 1) 执行 data.js（就是浏览器里 <script src="/data.js"> 做的事）
vm.runInContext(fs.readFileSync(dataPath, 'utf8'), ctx, { filename: 'data.js' });
const DATA = sandbox.window.FOOTBALL_DATA;
if (!DATA || !DATA.leagues) throw new Error('data.js 没有定义 window.FOOTBALL_DATA');

// 2) 从页面里取出“纯分析引擎”那段脚本并执行
const html = fs.readFileSync(pagePath, 'utf8');
const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const analytics = blocks.find((b) => b.includes('analyzeLeague') && b.includes('Analytics'));
if (!analytics) throw new Error('页面里找不到分析引擎');

for (const name of ['U', 'Analytics']) {
  if (blocks.some((b) => b.includes(`global.${name} =`)) && name !== 'Analytics') {
    const blk = blocks.find((b) => b.includes(`global.${name} =`));
    vm.runInContext(blk, ctx, { filename: name + '.js' });
  }
}
vm.runInContext(analytics, ctx, { filename: 'analytics.js' });

const A = sandbox.window.Analytics;
if (!A) throw new Error('分析引擎没有挂到 window.Analytics');

let bad = 0;
let totalPlayed = 0;
for (const lg of DATA.leagues) {
  const a = A.analyzeLeague(lg);
  const played = a.teams.reduce((s, t) => s + t.p, 0);
  totalPlayed += played;
  const champ = a.teams[0];
  const ok = played === lg.matches.length * 2 && a.matches.length === lg.matches.length;
  if (!ok) bad += 1;
  console.log(
    `${lg.id.padEnd(4)} 场次 ${String(lg.matches.length).padStart(3)}  队员场次和 ${String(played).padStart(3)}  ` +
      `领头羊 ${champ.name} ${champ.pts}分  ` +
      `场均进球 ${a.summary.avgGoals.toFixed(2)}  xG ${a.summary.avgXg ? a.summary.avgXg.toFixed(2) : '—'}  ` +
      (ok ? '' : '<== 不一致')
  );
}
console.log(`\n联赛数 ${DATA.leagues.length}  总场次 ${DATA.meta.matchCount}  队员场次合计 ${totalPlayed}  ` +
  `asOf ${DATA.meta.asOf}  buildId ${DATA.meta.buildId}`);
console.log(bad === 0 ? '分析引擎在新数据上运行正常' : `${bad} 个联赛数据不一致`);
process.exit(bad === 0 ? 0 : 1);
