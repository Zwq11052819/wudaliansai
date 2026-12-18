# live/ —— A 档：静态托管 + manifest 轮询

把单文件里的数据拆成 `dist/`，由 GitHub Actions **每日 12:10（北京时间）** 跑一次 `pipeline.py`，把静态产物发布到 GitHub Pages。浏览器只轮询 `manifest.json`，发现版本变化后刷新；**不需要后端、SSE 或数据库**。

```
GitHub Actions (cron 10 4 * * *，北京时间 12:10)
  └─ python live/pipeline.py
       ├─ src/fetch_data.py      # 5 个国内联赛 CSV
       ├─ src/fetch_pl_recent.py # 英超 CSV 滞后时补最新场次+xG
       ├─ src/fetch_ucl.py       # 欧冠联赛阶段 + 逐场 xG（最好努力，失败沿用旧数据）
       ├─ src/fetch_uel.py       # 欧联联赛阶段 + 逐场 xG（最好努力，失败沿用旧数据）
├─ src/fetch_uecl.py      # 欧协联联赛阶段 + 逐场 xG（最好努力，失败沿用旧数据）
├─ src/fetch_fixtures.py  # 未来 10 天赛程；3 天缓存，过期才刷新
       ├─ src/build_data.py      # data.js
       ├─ src/build_site.py      # dist/{index.html,data.js,live.js,manifest.json}
       └─ src/build_static.py    # 可抓取静态页/JSON/sitemap/robots/llms.txt
  └─ actions/deploy-pages → GitHub Pages
                                   ▲
浏览器 ── 每 60s 轮询 ./manifest.json ┘
```

## 快速开始

```powershell
# 全流程：下载五大联赛赛果 + 欧冠 + 欧联 + 欧协联 -> 编译 -> 拆分包（会覆盖 data/raw 的 CSV/UCL/UEL）
python live/pipeline.py

# 只用已有 CSV 重新构建
python live/pipeline.py --skip-fetch

# 同时刷新球员榜/阵容/伤停/教练/教练中译名/球员中文名（富化失败不阻断赛果构建）
python live/pipeline.py --full

# 本地静态预览：ETag / 304 / manifest
python live/serve.py --dir dist --port 8787
# 打开 http://127.0.0.1:8787/

# 静态链路自检（拆分路径、manifest、ETag/304、版本变化与还原）
python live/verify.py

# 在拆分后的数据上复算分析指标
node live/check_analytics.js dist/data.js dist/index.html
```

## 部署到 GitHub Pages

1. 把项目推到 GitHub 仓库（默认分支 `main`）。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**。
3. 推入 `.github/workflows/update.yml`；之后：
   - 每天 12:10（北京时间）自动跑（`10 4 * * *` UTC）；
   - 也可在 Actions 页面手动 **Run workflow**。
4. 页面地址：`https://<user>.github.io/<repo>/`。

工作流会先跑 `live/pipeline.py`，再跑 `live/verify.py`，全部通过才上传 `dist/` 并部署；失败时 GitHub Pages 保持上一版，不会发布半成品。

> GitHub 定时任务可能因平台负载延迟数分钟；需要更准时可改用 VPS 的 `cron`：
> `10 4 * * * cd /srv/five-league && python live/pipeline.py && rsync -a --delete dist/ /var/www/five-league/`

## 关键设计

| 点 | 做法 |
| --- | --- |
| 数据与视图分离 | `data.js` 外链，`index.html` 只有 ~157 KB 外壳 |
| 版本号 | `build_site.py` 对数据内容做 SHA-256（忽略构建时间），同数据同版本 |
| 缓存 | `data.js?v=<version>`；HTML `no-cache`；`manifest.json` 用 `?t=` 绕过缓存 |
| 原子发布 | Pages 部署成功才切换；构建/校验失败不发布 |
| 前端发现 | `live.js` 每 60s 轮询 `./manifest.json`，版本变化弹条并可自动刷新 |
| 状态保持 | 刷新前保存联赛/页签/滚动位置，刷新后恢复 |
| 相对路径 | 所有资源用相对路径，支持 GitHub Pages 的 `/<repo>/` 子路径 |

## 文件

| 文件 | 作用 |
| --- | --- |
| [`../src/build_site.py`](../src/build_site.py) | 单文件 → `dist/` 拆分包，写 manifest/版本号 |
| [`../src/live.js`](../src/live.js) | A 档客户端：轮询 manifest、提示、刷新、恢复视图 |
| `pipeline.py` | 采集（五大联赛 + 欧冠 + 欧联 + 欧协联）→ 编译 → 拆分构建；`--full` 可选富化 |
| [`../src/fetch_ucl.py`](../src/fetch_ucl.py) | 欧冠 36 队/90 场 + 逐场 xG，带缓存 |
| [`../src/fetch_uel.py`](../src/fetch_uel.py) | 欧联 36 队/90 场 + 逐场 xG，带缓存 |
| [`../src/fetch_uecl.py`](../src/fetch_uecl.py) | 欧协联 36 队/72 场 + 逐场 xG，带缓存 |
| [`../src/fetch_fixtures.py`](../src/fetch_fixtures.py) | 五大联赛 + 欧冠/欧联/欧协联未来 10 天赛程；按北京时间 3 天缓存，前端展示滚动 7 天 |
| [`../src/fetch_coaches.py`](../src/fetch_coaches.py) | 111 个唯一球队的主教练与当前赛季战绩 |
| [`../src/fetch_coach_names_zh.py`](../src/fetch_coach_names_zh.py) | 教练中文音译 |
| `serve.py` | 本地静态预览（ETag/304；保留旧 B 档接口便于对比） |
| `verify.py` | 静态链路 33 项检查，全绿返回 0 |
| `check_analytics.js` | 在 Node 中复算拆分后的数据 |

## 产物

```
dist/
  index.html        ~160 KB   页面外壳
  data.js           ~990 KB   数据（内容哈希当版本）
  live.js           ~8 KB     轮询与刷新逻辑
  manifest.json     <1 KB     version/asOf/matchCount/squadAsOf
  leagues/*.html              6 个联赛静态页（无 JS）
  teams/*.html                132 个球队静态页（无 JS）
  data/*.json                 联赛/球队 JSON 接口
  robots.txt / sitemap.xml
  llms.txt                    AI 抓取入口
  .nojekyll                   GitHub Pages 静态发布
```

## 可抓取静态层

`src/build_static.py` 在 `build_site.py` 之后运行，把同一份数据渲染成不依赖 JavaScript 的 HTML/JSON：

- 首页保留交互版，同时注入 `<noscript>` 静态索引、canonical、Open Graph、JSON-LD `Dataset`。
- 每个联赛页包含积分榜、近期赛果和球队链接；每个球队页包含战绩、近期比赛、阵容/伤停（有数据时）。
- `robots.txt` 允许抓取并指向 `sitemap.xml`；`sitemap.xml` 覆盖首页、6 个联赛页和 132 个球队页。
- `llms.txt` 给 AI 抓取器提供摘要、静态页与 JSON 链接。
- 首页的 JSON 接口：`/data/leagues.json`、`/data/teams.json`、`/data/{league}.json`。

## 说明

- 赛果与 xG：五大联赛来自 football-data.co.uk，欧冠/欧联/欧协联来自 FotMob；都是赛后补录，**不是比赛中秒级比分**。A 档目标是“打开即最新一轮”，不是 live 比分。
- 主教练：FotMob 球队页，含 111 个唯一球队；随 `--full` 刷新。
- 实时比分：页面顶部和「赛果」页提供 [football-data Livescore](https://livescore.football-data.co.uk/) 外链；该页面是第三方 widget，站点只做入口，不抓取、不参与积分/xG 计算。
- 球员榜/阵容/伤停/中文名是天级数据；默认流水线只刷新赛果。要刷新富化数据用 `python live/pipeline.py --full`，或单独跑对应 `fetch_*.py` 后重建。
- GitHub Actions 的 `GITHUB_TOKEN` 默认只读；本工作流只部署 Pages，不回写仓库，因此不需要额外 PAT。
- 若使用 Cloudflare Pages/Netlify，把构建命令设为 `python live/pipeline.py`，发布目录设为 `dist` 即可，前端代码不变。
