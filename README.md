# 五大联赛 + 欧冠 + 欧联 + 欧协联 · 球队数据分析

**永久在线地址：https://zwq11052819.github.io/wudaliansai/**

一个**零依赖、单文件、离线可用**的足球数据分析网页。内嵌 2026/27 赛季英超、西甲、意甲、德甲、法甲、欧冠、欧联与欧协联已进行的全部比赛（截至 2026-12-14，共 1011 场），打开即可分析，不需要安装、联网或启动服务器。另有 `dist/` 拆分版，由 GitHub Actions 每日 12:10 自动更新并部署到静态托管。

![工具预览](preview.png)

![未来一周赛程](preview-fixtures.png)

![欧冠积分榜](preview-ucl.png)

![欧联积分榜](preview-uel.png)

![欧协联积分榜](preview-uecl.png)

![胜平负预测](preview-prediction.png)

![球员榜](preview-players.png)

![伤停与阵容](preview-squad.png)

![主教练](preview-coach.png)

![伤停影响](preview-impact.png)

## 功能

- **积分榜**：20/18 队当前积分榜，支持按任意指标排序、中英文/缩写搜索、前四/欧战区/降级区标识。
- **欧冠联赛阶段**：36 队单循环排名，前 8 直通 16 强、9–24 附加赛、25–36 出局；支持同一套积分榜、赛果、xG、攻防象限与球队对比分析。
- **欧联联赛阶段**：36 队单循环排名，前 8 直通 16 强、9–24 附加赛、25–36 出局；与欧冠共用同一套分析、预测与静态页。
- **欧协联联赛阶段**：36 队单循环排名，前 8 直通 16 强、9–24 附加赛、25–36 出局；同样支持积分榜、赛果、xG、对比与预测。
- **攻防象限**：场均进球 × 场均失球散点图，可一键切换为 **xG × xGA**；含联赛平均线、四象限、球队标签和悬浮数据卡。
- **攻防榜**：进攻/防守 Top 10 条形榜，标注联赛平均位置。
- **球队对比**：同联赛最多 4 队，六维百分位雷达图 + 18 项指标对比（含 xG/xGA/xG 差），自动高亮每项最佳。
- **首页预测中心**：概览页直接选择主客队，Poisson 模型输出胜/平/负概率、预期进球与伤停修正；并新增**总进球数分布（0–5+ 球）**、大 2.5/小 2.5、双方进球概率、**最可能的前 6 个比分**，以及五大联赛的**半全场胜平负 9 种组合（HT/FT）**。
- **球队详情抽屉**：积分走势、能力百分位、主客场拆分、近 5 场比分、xG 表现、零封/大球/强强对话/赛程强度，以及**伤停名单（标注关键球员）与完整阵容**（按门将/后卫/中场/前锋分组）；新增**主教练**信息（中文译名 + 英文原名、国籍/年龄、当前赛季胜平负、场均积分、胜率）和**伤停影响分析**（缺阵身价占阵容比例、影响等级、关键球员数）。
- **球员榜**：当前联赛射手榜、助攻榜 Top 10（含出场数、所属球队、球员头像），球员名中文音译并保留英文原名；头像来自 FotMob，加载失败自动回退为姓名缩写。
- **赛果浏览**：按月份、球队筛选，按日期分组；点击队名查看详情。
- **未来一周赛程**：新增「未来一周」页签，聚合五大联赛 + 欧冠/欧联/欧协联未来 7 天赛程（北京时间），按日期分组、可按赛事筛选；每场同时展示**胜平负概率、预期总进球/大小 2.5、最可能的前二比分**，五大联赛还展示**半全场 9 种组合**；赛程缓存每 3 天自动刷新。
- **联赛对比**：五大联赛场均进球、场均 xG、主胜率、平局率、大 2.5 球、积分差等横向对比。
- **实用细节**：深/浅主题、响应式移动端布局、CSV 导出（含 xG 字段）、键盘可操作、数据口径说明弹窗。
- **界面 V2**：夜景球场视觉，动态极光与细颗粒背景、联赛色 Hero、玻璃拟态卡片、胶囊导航、KPI 浮起反馈；暗/亮主题与移动端同步适配，静态联赛/球队页也使用同一套视觉系统。
- **实时比分入口**：顶部与「赛果」页提供 football-data Livescore 外链，查看进行中/当日比分；该比分不参与本站积分、xG 与预测计算。
- **可抓取静态层**：除交互版外，构建时生成联赛/球队静态 HTML、`robots.txt`、`sitemap.xml`、`llms.txt` 与 JSON 数据接口；不执行 JavaScript 的搜索引擎/AI 抓取器也能读取积分榜、赛果、阵容与伤停。

## 使用

直接双击打开：

```text
五大联赛球队数据分析工具.html
```

页面已经内嵌全部数据与脚本，可以复制到任何电脑离线打开，也可以放到静态网站托管。

### 本地网页链接

如果希望通过浏览器链接访问，而不是双击文件，可在项目根目录运行：

```bash
python -m http.server 8765 --directory site
```

然后打开 `http://127.0.0.1:8765/`。`site/` 是 A 档拆分版的发布镜像（`index.html` + `data.js` + `live.js` + `manifest.json`），页面打开后会轮询 `manifest.json`；重建后把 `dist/` 内容复制到 `site/` 即可。服务只暴露 `site/` 目录，不会暴露工作区其他文件。

### 实时更新（A 档）

零后端方案：GitHub Actions 每天 12:10（北京时间）跑一次 `pipeline.py`，把 `dist/` 部署到 GitHub Pages；前端每 60 秒轮询 `manifest.json`，发现版本变化后提示并刷新。

- 定时：`.github/workflows/update.yml`，`10 4 * * *`（UTC，对应北京时间每日 12:10）
- 构建：`python live/pipeline.py`（五大联赛赛果 + 欧冠 + 欧联 + 欧协联）；`--full` 可同时刷新球员/阵容/伤停/中文名
- 未来赛程：`fetch_fixtures.py` 以北京时间为准做 3 天缓存；每日构建只在缓存过期时重新抓取，过期刷新后会把 `fixtures.json` 回写仓库供后续运行复用；页面展示滚动 7 天窗口
- 发布：GitHub Pages（Actions artifact），失败不覆盖上一版
- 客户端：`src/live.js`，无 SSE、无 API，保留刷新前的联赛/页签/滚动位置
- 本地验证：`python live/verify.py`；详细说明见 [live/README.md](live/README.md)

> 赛果和 xG 是赛后数据，不是比赛中的秒级比分；A 档目标是“打开即最新一轮”。

### 可抓取静态层

构建时由 `src/build_static.py` 额外生成一套无 JavaScript 页面：

- 联赛页：`/leagues/pl.html`、`/leagues/ucl.html` 等
- 球队页：`/teams/pl-ars.html`、`/teams/ucl-rma.html` 等 168 个
- 数据接口：`/data/leagues.json`、`/data/teams.json`、`/data/{league}.json`
- `/robots.txt`、`/sitemap.xml`、`/llms.txt`
- 首页增加 `<noscript>` 静态索引、canonical、Open Graph 和 JSON-LD `Dataset`

示例：https://zwq11052819.github.io/wudaliansai/leagues/ucl.html

## 数据说明

- 数据源：[football-data.co.uk](https://www.football-data.co.uk/)，2026/27 赛季五大联赛 CSV。该站点数据面向个人使用免费，**请勿用于商业产品或自动化数据训练**。
- 英超最新场次补录：FotMob 英超联赛页与比赛页（CSV 尚未收录时使用，含 xG）。
- 实时比分入口：[football-data Livescore](https://livescore.football-data.co.uk/)（外部页面，仅提供比分，不参与本站计算）。
- 欧冠数据源：[FotMob Champions League](https://www.fotmob.com/leagues/42/overview/champions-league)，2026/27 联赛阶段 36 队 108 场已赛果与逐场 xG；公开页面数据，建议仅用于个人分析。
- 欧联数据源：[FotMob Europa League](https://www.fotmob.com/leagues/73/overview/europa-league)，2026/27 联赛阶段 36 队 90 场已赛果与逐场 xG；公开页面数据，建议仅用于个人分析。
- 欧协联数据源：[FotMob Conference League](https://www.fotmob.com/leagues/10216/overview/conference-league)，2026/27 联赛阶段 36 队 72 场已赛果与逐场 xG；公开页面数据，建议仅用于个人分析。
- 球员榜数据源：[ESPN Soccer](https://www.espn.com/soccer/)，仅嵌入联赛进球/助攻 Top 10；每日随流水线自动刷新，`players.json` 的 asOf 取抓取当日日期。球员名为中文音译并保留英文原名，球队名使用中文。球员头像使用 FotMob 公开 CDN 图片，按 FotMob 球员 ID 关联，加载失败时显示姓名缩写。
- 未来赛程数据源：[ESPN Soccer](https://www.espn.com/soccer/)，抓取未来 10 天五大联赛与欧冠/欧联/欧协联赛程，前端按滚动 7 天窗口展示；`fixtures.json` 按北京时间计算 3 天缓存，每日流水线仅在缓存过期时刷新赛程。
- 未来赛程预测：每场比赛的胜平负、总进球（预期总进球、大小 2.5、最可能总进球）和前二比分均由当前联赛的 Poisson 模型实时计算；伤停修正与球队详情页一致，因此会随每日数据更新。
- 半全场预测：五大联赛 705 场原始 CSV 均含半场比分（`HTHG`/`HTAG`/`HTR`），网站数据已同步保存；模型把全场 λ 按各联赛历史半场进球占比拆成上、下半场两个独立 Poisson，枚举半场与全场 9 种组合。欧冠/欧联/欧协联暂无半场历史数据，不提供半全场预测。
- 阵容与伤停数据源：[FotMob](https://www.fotmob.com/)；覆盖 96 支球队的当前赛季阵容（2,546 名球员）、370 条伤停状态（其中 79 条为关键球员）。**关键球员定义为队内身价前 3，或身价 ≥ 3000 万欧元**（FotMob 估值），仅用于伤停重要性提示；伤停以数据源标注为准，可能未覆盖全部停赛。**伤停影响 = 伤停球员身价按状态加权后 ÷ 阵容总身价**；伤停 1、出战存疑 0.5、恢复训练 0.25，**含全部伤停**；≥25% 或关键球员 ≥3 人记为“高”，≥12% 或关键球员 ≥2 人记为“中”。FotMob 为公开页面数据，建议仅用于个人分析，再分发前请核对数据源条款。
- 主教练数据源：FotMob 球队页，覆盖 111 个唯一球队（五大联赛 96 + 欧冠 36，去重后；欧联部分球队复用）；含姓名、国籍、年龄、当前赛季胜平负/场均积分/胜率；教练中文名为 MyMemory 机器音译，英文原名保留。
- 球员中文名：MyMemory + 子代理模型机器音译，英文原名保留；个别冷门姓名可能存在非标准译法。
- 胜平负预测：Poisson 模型基于双方 xG/进球与失球；伤停修正把缺阵身价占比（上限 25%）乘以 0.4 得到调整幅度，降低本方进攻、提高对手进攻。仅作分析参考，不构成投注建议。
- 欧冠/欧联/欧协联暂未接入球员榜、阵容与伤停；三项欧战球队详情中的这部分会显示暂无数据。
- 覆盖：5 个国内联赛 + 欧冠 + 欧联 + 欧协联，204 支球队（96 + 36 + 36 + 36）、1011 场已进行比赛（截至 2026-12-14）；各队场次可能因延期/补赛不同（国内 11–15 场，欧冠 6 场，欧联/欧协联 5 场）。
- 英超补录：football-data.co.uk CSV 尚未收录的最新场次（2026-12-01/02 共 9 场）由 FotMob 补入，含 xG；CSV 更新后自动去重。
- 原始数据包含比分、xG、射门、射正、角球、犯规、红黄牌等；**不含控球率、传球等事件数据**。
- 所有积分、排名、场均、零封、大球率、主客场拆分、对手强度、百分位等指标均由原始数据在浏览器中计算。
- 同分排名按「积分 → 净胜球 → 进球数」排序，未实现部分联赛的相互战绩细则；用于分析足够，但不应作为官方排名依据。
- 赛季仍在进行中，页面显示的是当前积分榜和当前指标，会随数据更新变化。

## 项目结构

```text
.
├─ 五大联赛球队数据分析工具.html   # 构建产物：单文件离线工具
├─ dist/                            # A 档拆分包（index/data.js/live.js/manifest）
├─ site/                            # 静态服务镜像（dist 的副本，供本地/隧道访问）
├─ live/                            # 采集流水线、静态预览、A 档自检
├─ .github/workflows/update.yml     # 每日 12:10 更新并部署 GitHub Pages
├─ preview.png                      # 总览预览图
├─ preview-ucl.png                  # 欧冠联赛阶段预览图
├─ preview-uel.png                  # 欧联联赛阶段预览图
├─ preview-uecl.png                 # 欧协联联赛阶段预览图
├─ preview-prediction.png           # 球队对比胜平负预测预览图
├─ preview-players.png              # 球员榜预览图
├─ preview-fixtures.png             # 未来一周赛程预览图
├─ preview-squad.png                # 伤停与阵容预览图
├─ preview-coach.png                # 主教练数据预览图
├─ preview-impact.png               # 伤停影响分析预览图
├─ README.md
├─ data/raw/2026-27/               # 原始 CSV（五大联赛）+ ucl.json + 球员/阵容/教练 JSON
├─ src/
│  ├─ index.template.html          # 页面骨架
│  ├─ styles.css                   # 视觉样式
│  ├─ static.css                   # 静态联赛/球队页视觉样式
│  ├─ data.js                      # 由 build_data.py 生成的嵌入数据
│  ├─ util.js                      # 通用工具
│  ├─ analytics.js                 # 赛果 → 指标计算引擎（纯函数）
│  ├─ charts.js                    # 原生 SVG 图表
│  ├─ app.js                       # 状态、渲染、交互
│  ├─ build_data.py                # 原始 CSV/球员/阵容 JSON → data.js
│  ├─ build_html.py                # 内联资源 → 单文件 HTML
│  ├─ build_site.py                # data.js → dist/ 拆分包 + manifest
│  ├─ build_static.py              # 静态联赛/球队页 + sitemap/robots/llms.txt
│  ├─ live.js                      # A 档前端：轮询 manifest、提示刷新
│  ├─ fetch_data.py                # 可选：重新下载球队赛果 CSV
│  ├─ fetch_pl_recent.py           # 英超 CSV 滞后时从 FotMob 补最新场次+xG
│  ├─ fetch_ucl.py                 # 可选：重新下载欧冠联赛阶段与逐场 xG
│  ├─ fetch_uel.py                 # 可选：重新下载欧联联赛阶段与逐场 xG
│  ├─ fetch_uecl.py                # 可选：重新下载欧协联联赛阶段与逐场 xG
│  ├─ fetch_fixtures.py            # 未来 10 天五大联赛/欧战赛程（3 天缓存）
│  ├─ fetch_players.py             # 可选：重新下载球员榜
│  ├─ fetch_squads.py              # 可选：重新下载阵容与伤停
│  ├─ fetch_coaches.py             # 可选：重新下载主教练数据
│  ├─ fetch_coach_names_zh.py      # 可选：重新生成教练中文译名
│  └─ fetch_names_zh.py            # 可选：重新生成球员中文音译
└─ test/
   └─ analytics.test.js            # 数据一致性 / 指标单元测试
```

## 开发与重建

需要 Python 3（仅标准库）和 Node.js（跑测试）。

```bash
# 可选：重新下载 2026/27 球队赛果（会覆盖 data/raw/2026-27 的 CSV）
python src/fetch_data.py

# 英超 CSV 滞后时补最新场次与 xG（会写入 pl_recent.json）
python src/fetch_pl_recent.py

# 可选：重新下载欧冠联赛阶段与逐场 xG（会覆盖 ucl.json）
python src/fetch_ucl.py

# 可选：重新下载欧联联赛阶段与逐场 xG（会覆盖 uel.json）
python src/fetch_uel.py

# 可选：重新下载欧协联联赛阶段与逐场 xG（会覆盖 uecl.json）
python src/fetch_uecl.py

# 未来一周赛程：3 天缓存，过期才重新抓取（会更新 fixtures.json）
python src/fetch_fixtures.py

# 可选：重新下载球员榜（会覆盖 data/raw/2026-27/players.json）
python src/fetch_players.py

# 可选：重新下载阵容与伤停（会覆盖 data/raw/2026-27/squads.json）
python src/fetch_squads.py

# 可选：重新下载主教练数据（会覆盖 data/raw/2026-27/coaches.json）
python src/fetch_coaches.py

# 可选：重新生成教练中文译名（写入 coach_names_zh.json）
python src/fetch_coach_names_zh.py

# 可选：重新生成球员中文音译（会写入 player_names_zh.json）
python src/fetch_names_zh.py

# 原始 CSV/球员/阵容 JSON → src/data.js
python src/build_data.py

# 内联 CSS/JS/数据 → 单文件 HTML
python src/build_html.py

# A 档：下载赛果 → data.js → dist/ 拆分包（含 manifest/版本号）
python live/pipeline.py

# A 档静态链路自检
python live/verify.py

# 数据一致性测试：场次、进失球平衡、积分公式、xG 覆盖、球员榜、阵容/伤停、中文名、排名、百分位等
node test/analytics.test.js
```

## 实现要点

- 数据层只存球队索引、比分与 xG，所有指标在浏览器端计算；`src/analytics.js` 是纯函数，可在 Node 中单测。
- 图表全部由原生 SVG 生成，不依赖任何 CDN 或第三方库。
- 页面使用 CSS 变量实现主题切换；图表颜色通过 `var(--series-*)` 等变量自动适配。
- 单文件构建时由 Python 将样式、脚本、数据内联到 HTML，避免 `file://` 下的模块/跨域限制。
- A 档拆分包把数据放到带内容哈希的 `data.js`，页面只保留视图外壳；`manifest.json` 是唯一版本入口，前端轮询它即可发现更新。
- GitHub Actions 失败时不部署，线上保持上一版；所有资源用相对路径，兼容 GitHub Pages 的项目子路径。
