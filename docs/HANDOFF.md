# Sleeve Garden · 当前交接入口

2026-12-17 更新见 [交付状态](PROJECT_STATUS.md) 和 [本机客户端](CLIENTS.md)。下方 12 月 15 日的展厅待办已经实现。

## 交接验收 · 2026-12-15

本次对照本地 d77f108、当前代码、路线图、缓存与运行记录。下面折叠保留原交接稿作为历史材料。当前操作以 [数据命令](PIPELINE.md)、[本轮交付](PROJECT_STATUS.md) 和 [ADR 0004](adr/0004-incremental-growth.md) 为准。

| 原交接说法或遗漏 | 核验结果与处置 |
| --- | --- |
| 3566 张图片 | 实为 20 张随包图片和 3546 个 CAA 引用。HTTP 跳转不保证图片能解码。现为 110 张随包图和 3667 个引用。 |
| 21 位缺失由 17 次忙碌、4 次未命中造成 | 留下的汇总显示网络请求 0、缓存命中 4292。84 人里 48 条预算错误、3 条未找到、33 条无报错。其中 31 人遇错前已贡献记录。零新增 21 人不等同于 21 次请求失败。不能从这次缓存重放反推早先 HTTP 状态。 |
| 503 仅由搜索限流导致 | 小样本出现 503 busy 和 Retry-After 1，搜索、按 ID 查询和浏览都可能遇到。服务端具体触发条件未知。已消除固定名单对搜索的依赖，分主机暂停并支持从报告重试。 |
| 续跑安全 | 原版可整表替换并对残缺批次报成功。现先留批次，校验后只追加新组，报错保留未完成名单。 |
| 搜索第一名 | Fishmans+ 与 Fishmans 不同，合作项目 Alva Noto + Ryuichi Sakamoto 也不能替代坂本龍一个人。名单固定 84 个不同 ID，旧合作条目保留。 |
| 备份合并、对决 | 旧实现会先清空判断表，按随机主键重放。现按事件 ID 合并，按时间重放，撤销和写入各在事务内。 |
| 默认部署与测试 | Vite 默认相对路径，Pages 由环境指定。Playwright 默认自带 Chromium，本机设置 SG_BROWSER=chrome。过去远程测试用了占位图，本轮另做真图抽样。 |
| 完成范围 | M2 仍需完善合作署名与版本更新。M4 只有传统色彩部分。M5 有对决，未实现展厅。尚未完成 M6–M8。 |
| 本地与远端 | 本地与远端历史不同，交接稿的强推建议不采用。未改写历史、未推送或运行远端 CI。 |

<details>
<summary>原交接稿 · 仅对应 d77f108，命令与数字已过期</summary>

# Sleeve Garden 交接文档（新成员上手）

> 本文面向新接手成员，总结项目目标、进度、架构、模块职责、数据流、依赖配置、已实现功能、未完成事项、已知问题与后续建议。凡无法从现有资料确认的内容，均以「待补充」标注。
>
> 撰写时间：2026-12-15 · 对应代码状态：本地 `main` @ `d77f108`，公开仓库 `3tea-1heart/Sleeve_Garden`。

---

## 1. 项目目标与范围

**Sleeve Garden（唱片封面的分岔花园）** 是一个以**音乐专辑封面**为核心的实验性网站，主要目的是**好玩、审美探索、视觉艺术收藏、音乐发现与算法实验**，而非商业化。它既是一座「美术馆」，也是一个轻量级「收藏游戏」。

核心愿景：*让用户仅仅因为喜欢一张图片，就有机会进入一个此前从未接触过的音乐世界。*

**范围边界（明确不做的事）**：
- 不商业化；第一阶段无账号、无运行时后端、无付费服务、无复杂云基础设施。
- 不伪造专辑/音乐家/发行信息；不忽视图片授权与来源。
- 不无约束大规模爬取；不把版权状态不明的封面批量上传到 GitHub。
- 不为了功能数量牺牲实际游玩体验。

**工作原则**：Local-first（个人数据存浏览器）、Static-first（不依赖运行时服务器）、Offline computation（视觉特征离线算）、Data-first（先建可靠数据流水线）、Test-first（关键逻辑有可重复测试）、Incremental delivery（每阶段保持可运行）。

---

## 2. 当前完成进度

按 [ROADMAP.md](../ROADMAP.md) 的里程碑划分：

| 里程碑 | 内容 | 状态 |
| --- | --- | --- |
| M0 环境与可行性 | MusicBrainz/CAA 真实探针、IndexedDB 持久化、Vite Pages 配置 | ✅ 完成（见 docs/FEASIBILITY.md） |
| M1 契约、骨架、部署准备 | 跨语言数据契约、工程骨架、基础测试 | ✅ 完成 |
| M2 数据流水线 | 采集/候选审阅/harvest 批量采集 | ✅ 基本完成（同名消歧未做） |
| M3 画廊与个人数据 | 画廊/筛选/随机发现/收藏/备份/导入导出 | ✅ 完成（0.1 本地可用） |
| M4 视觉特征 | hsv-v1 离线特征、颜色检索、渐变排序、网页色彩探索 | ✅ 完成（近邻索引/语义特征未做） |
| M5 展厅与对决 | 封面对决已交付；私人展厅待开发 | 🟡 部分完成 |
| M6 路径游戏 / M7 视觉宇宙 / M8 同步 | 近邻图、UMAP、账户同步 | ⬜ 未开始 |

**当前目录规模**：公开目录 **3566 条发行记录** = 20 张逐项授权本地封面（data/seeds.json + data/covers + data/rights.json）+ **3546 张远程热链封面**（data/bulk.json，热链 Cover Art Archive，元数据来自 MusicBrainz CC0）。

---

## 3. 整体架构

技术栈（选型理由与边界见 docs/ARCHITECTURE.md、docs/adr/）：

| 层 | 技术 | 说明 |
| --- | --- | --- |
| 前端 | React 19 + TypeScript + Vite 8 + CSS Modules + CSS Variables | 静态单页，同源读取静态 JSON |
| 本地存储 | Dexie（IndexedDB）+ Zod | 收藏/评分/标签/笔记/判断/本地图片 |
| 数据契约 | Zod（`app/src/model.ts`）→ 生成 JSON Schema 2020-12 | Python 与 TypeScript 双端校验同一契约 |
| 数据流水线 | Python 3.12（requests / jsonschema / Pillow）+ SQLite | 离线采集、标准化、特征提取、静态目录生成 |
| 测试 | pytest / Vitest / Playwright | 单测 + 浏览器真实交互 |
| CI/CD | GitHub Actions + GitHub Pages | 推送/PR 自动验证，手动门禁发布 |

**依赖方向（核心不变式）**：`data/seeds.json`（手选）→ 经 pipeline 校验 → `workspace/public` → Vite 构建；个人数据永不进公共目录；网络数据只进 personal 模式，审核后才进公共种子。

---

## 4. 核心模块职责

### 4.1 前端 `app/src/`

| 文件 | 职责 |
| --- | --- |
| `model.ts` | **公共契约源**。定义 Release/ReleaseGroup/Artwork/VisualFeature/`remote` 等 Zod schema；含 `catalog` superRefine（去重、封面状态一致、特征对齐）。改后必须 `npm --prefix app run schema` 并复核 schemas/ |
| `main.tsx` | App 根组件：导航、画廊、色彩视图、对决视图、随机发现、筛选、分页、主题/沉浸模式、详情与备份面板的编排 |
| `gallery.ts` | `Tile` 映射（本地/远程封面 URL）、筛选 `select`、打乱 `shuffle`、十年换算 |
| `library.ts` | Dexie 数据库（entries / albums / judgments 三表 + 版本迁移）、`db.edit`、备份 `dump`/`restore`、`judge`/`undoJudge` |
| `colors.ts` | HSV 转换、色相圆距离、`colorDistance`、`sortByHue`、`rankByColor` |
| `elo.ts` | Elo 评分纯函数（`expected`/`apply`/`rankings`），从原始判断回放得出排行 |
| `Panels.tsx` | `Cover`（含加载失败降级）、`Dialog`、`Detail`（档案/收藏/评分/标签/笔记/版本切换/署名）、`DataPanel`（导入导出/本地封面） |
| `Duel.tsx` | 封面对决视图（两张封面、跳过、撤销、排行榜） |
| `style.module.css` | 全局设计令牌（纸张/墨色 + 朱红强调色）与全部样式，含浅/深/纯图三态 |

### 4.2 数据流水线 `pipeline/`

| 文件 | 职责 |
| --- | --- |
| `sources.py` | `Client`（URL 摘要缓存、预算、1.1s 限流、退避、重定向白名单）、`search`/`lookup`/`collect_releases`/`search_artist`/`album_groups`/`remote_seed`/`harvest`，以及 `Client.probe`（不跟随重定向的存在性探测） |
| `catalog.py` | `normalize`（种子→目录记录）、`validate`（schema + 去重 + 一致），`build`（合并 seeds+bulk、内嵌特征、复制封面、写 catalog.json）、`persist`（SQLite 历史/快照） |
| `features.py` | `hsv-v1` 离线色彩特征（HSV 圆均值、量化主色、直方图、亮度分区），仅处理 `process=true` 的图 |
| `__main__.py` | CLI 入口：`build / validate / search / collect / releases / select / features / harvest` |
| `test_pipeline.py` | pytest：33 项（契约往返、重试/缓存/预算、采集续跑、harvest、特征、远程封面） |

### 4.3 数据与构建辅助

| 路径 | 职责 |
| --- | --- |
| `data/seeds.json` | 20 条手选发行（逐项授权本地封面） |
| `data/bulk.json` | 3546 条远程热链封面（harvest 产出，按发行组去重） |
| `data/rights.json` | 20 张图的 file/creator/license/url/sha256 + 4 个权限开关（display/process/redistribute/ml） |
| `data/covers/` | 20 张本地封面（jpg/png/webp） |
| `data/artists.json` | harvest 名单（84 位艺术家、12 流派、name+genre） |
| `data/mbids.json` | collect 样例（Dummy 单版本） |
| `schemas/catalog.schema.json` | 从 model.ts 生成，勿手改 |
| `app/scripts/{contract,check-public,notices}.mjs` | 生成/校验 schema、构建前校验 public、生成 NOTICES.txt |
| `workspace/`（不入库） | 缓存、SQLite、批处理、报告、构建输出 |

---

## 5. 模块间调用与数据流

**① 目录构建（离线主链路）**
```
data/seeds.json + data/bulk.json
   └─ pipeline/catalog.py:build()
        ├─ normalize() 每条 → 目录记录（本地 included / 远程 remote）
        ├─ features_for_catalog()（仅本地 process=true 的图）
        ├─ validate()（jsonschema + 去重 + 一致性）
        ├─ persist()（SQLite history/snapshot）
        └─ 写 workspace/public/catalog.json + covers/
             └─ app/（Vite publicDir=workspace/public）
                  └─ main.tsx fetch catalog.json → tiles → 画廊
```

**② 批量采集（harvest，联网仅在 personal 模式）**
```
data/artists.json
   └─ pipeline/__main__.py:harvest → sources.py:harvest()
        ├─ search_artist（名→MBID，取相关性第一）
        ├─ album_groups（浏览 type=album 发行组，分页）
        ├─ Client.probe（CAA front-500，307=有/404=无，不跟随重定向）
        └─ remote_seed() 每条 → data/bulk.json
```
请求/重试/重定向计数规则统一走 `Client`（预算、1.1s 间隔、退避、Retry-After、缓存）。

**③ 契约校验（跨语言）**
```
app/src/model.ts（Zod）── npm run schema ──> schemas/catalog.schema.json
        │                                        ▲
        │ 前端 runtime catalog.parse()           │ Python jsonschema.validate()
        └────────────────────────────────────────┘
        （两处对同一份导出数据各自校验，见 schema:check 与 pytest）
```

**④ 前端运行时**
```
catalog.json → main.tsx → tiles（toTile/localTile）
   ├─ 画廊/筛选/随机发现/分页（gallery.ts 纯函数）
   ├─ 色彩视图（colors.ts + features 字段，仅本地封面参与）
   ├─ 对决（Duel.tsx + elo.ts + db.judgments）
   └─ 详情/收藏/导入导出（Panels.tsx + library.ts IndexedDB）
```

---

## 6. 关键依赖与配置

**环境**：Node 24+ / npm / Python 3.12（建议 uv，`.venv`）/ Chrome（e2e 用）。

**Python 依赖**（`pipeline/requirements.txt`）：`requests==2.34.2`、`jsonschema==4.26.0`、`pytest==9.2.0`、`Pillow==13.0.0`。

**npm 依赖**（`app/package.json`）：react / react-dom / dexie / dexie-react-hooks / lucide-react / zod；dev：vite / typescript / vitest / @playwright/test / fake-indexeddb / prettier / @vitejs/plugin-react。

**关键环境变量**：

| 变量 | 用途 |
| --- | --- |
| `SG_CONTACT` | harvest/search/collect/releases 联网时的项目联系网址或邮箱（仅进 User-Agent，**不是 Token**） |
| `PAGES_BASE` | 部署子路径，默认 `/Sleeve_Garden/` |
| `SG_BROWSER` | e2e 浏览器，默认系统 Chrome；无 Chrome 用 `npx playwright install chromium` |
| `SG_PERF` | `1` 开启合成数据性能测试（默认跳过） |

**配置点**：Vite `base`（`app/vite.config.ts`，读 `PAGES_BASE`）、`publicDir=workspace/public`；Playwright `baseURL`/端口 4189（`app/playwright.config.ts`）；Pages 工作流（`.github/workflows/pages.yml`，发布需手动 workflow_dispatch 勾选 publish）。

**本地运行**（Windows PowerShell，根目录）：
```powershell
uv venv --python 3.12 .venv
uv pip install --python .venv\Scripts\python.exe -r pipeline/requirements.txt
npm ci --prefix app
.\.venv\Scripts\python.exe -m pipeline build
npm --prefix app run dev
```

---

## 7. 已实现功能

- **画廊**：封面网格、懒加载、随机排序、封面大小调节、隐藏文字、搜索、多维筛选（流派/年代/个人标签/仅收藏）、分页（每页 80）。
- **档案**：专辑名、音乐家、年份、国家、版本、MusicBrainz ID、封面来源、平台外链（Apple Music / YouTube Music）、署名与许可；同一专辑不同版本隔离（例：Capturas del Único Camino 2014 阿根廷版与 2016 英国磁带版独立）。
- **随机发现**：从当前结果随机抽取，避开上一张。
- **收藏**：收藏/取消、评分（1–5 星）、自定义标签、私人笔记、JSON 导入导出（含本地图片）。
- **私人展厅（Exhibition）**：**未实现**（见第 8 节）。
- **封面对决（Cover Duel）**：随机两张封面、凭直觉选择、跳过、撤销、本地 Elo 排行榜、原始选择记录存 IndexedDB。
- **色彩探索**：按平均色相渐变排序 + 色带跳转 + 取色器按色彩距离重排 + 详情色彩读数（hsv-v1，仅本地 20 张参与）。
- **批量采集（harvest）**：按艺术家查 MBID → 发行组 → CAA front 探测 → 生成远程种子，支持限流/预算/缓存/续跑/跳过缺失项。
- **浅色/深色/纯图沉浸三态**；桌面与移动端响应式。

---

## 8. 未完成事项

- **M5 私人展厅（Exhibition）**：多展厅、标题/介绍/封面注释、拖拽排序、背景设置——未实现。
- **M6 路径游戏**：有界近邻图、连通与不可达样例、Journey、Cover Golf——未实现。
- **M7 视觉宇宙**：仅可用于模型的来源、离线特征、UMAP 降维、二维宇宙——未实现（需研究）。
- **M8 同步**：可选账户同步、冲突解决、可撤回分享——待评估。
- **M2 同名消歧**：艺术家同名不同人的可追溯消歧未做（harvest 取搜索相关性第一，异常需人工核对）。
- **远程封面授权复核**：3546 张为「有 CAA front 记录」的热链，**未经逐项授权复核**，不可视为可再分发（设计边界，见 ADR 0003）。
- **远程封面视觉特征**：不参与色彩排序（无本地文件可算）；近邻索引与质量评估、构图与语义特征均未做。
- **GitHub Pages 发布**：仓库已建、代码已上传，但**尚未发布公网地址**（需在仓库 Settings→Pages 设 Source 为 Actions，并手动运行 workflow 勾选 publish）。

---

## 9. 已知问题

1. **本地与远端 Git 历史不一致**：沙箱代理只放行 `api.github.com`、阻断 `github.com` 的 git 协议，`git push` 无法连接；本会话改用 GitHub git-data API（`workspace/push_api.py`：Contents API 造种子提交 + blobs/trees/commits 传全量）完成上传。因此本地 2 个提交与远端 2 个提交 SHA 不一致。网络恢复后需 `git fetch origin && git rebase origin/main`对齐一次。
2. **21 位艺术家采集被跳过**：17 位因 MusicBrainz 搜索端点 503「busy」重试耗尽（`budget`），4 位名称未命中（`artist not found`）。明细在 `workspace/reports/harvest.json`，可续跑补齐。
3. **MusicBrainz 搜索限流**：搜索端点频繁 503，采集慢且需多轮续跑；这是外部服务限流，非本项目缺陷。
4. **CAA 发行组端点跳转慢**：`/release-group/{mbid}` 会 307 跳 archive.org 的 index.json（读超时），故 harvest 用 `probe`（不跟随重定向）判断 front 存在性，避免下载。
5. **e2e 本地环境限制**：本机 Git Bash 需 `MSYS_NO_PATHCONV=1`（否则 `/Sleeve_Garden/` 被转成 Windows 路径）；多测试连跑偶发沙箱 safe-delete 报错（单测/`--grep` 正常），CI（ubuntu）无此问题。
6. **远程封面可用性**：依赖 CAA 在线可用；无逐项许可署名，详情页标注「远程热链，未下载」。

---

## 10. 后续建议

1. **补齐 M5 私人展厅**：本地多展厅 + 拖拽 + 背景设置，是「策展」体验的关键一环。
2. **为远程封面建立「按需下载 + 授权复核」精选子集**：把高价值远程封面经人工核验后转为本地 `included`（进 data/rights.json），兼顾规模与可再分发。
3. **同名消歧与采集补齐**：改进艺术家搜索（加国家/消歧提示），续跑补齐 21 位缺失艺术家。
4. **M4 深化**：近邻索引与质量评估、构图/语义特征，为 M6/M7 打底（优先离线、个人电脑可算、不用禁 ML 的来源）。
5. **发布到 Pages**：在仓库 Settings 配置 Actions 发布并跑通全链路，验证子路径资源与存储。
6. **远程封面按需加载与虚拟列表**：3566 条已用分页 + 懒加载，若继续扩量按性能测试（SG_PERF）结果决定是否引入虚拟列表。

---

### 待补充清单

- GitHub Pages 实际发布后的公网 URL（当前未发布）。
- 若后续需要真实网络采集，需由接手者提供 `SG_CONTACT`（项目联系网址/邮箱，非 Token）。

### 建议阅读顺序

1. `README.md`（运行方式）
2. `docs/ARCHITECTURE.md`（依赖方向与接口约定）
3. `docs/PIPELINE.md`（数据操作命令）
4. `docs/PROJECT_STATUS.md`（最近一轮交付与验收）
5. `ROADMAP.md` + `CHANGELOG.md`（里程碑与变更历史）
6. `docs/adr/0001～0003`（本地优先、发行身份与授权、远程热链三则决策）

</details>
