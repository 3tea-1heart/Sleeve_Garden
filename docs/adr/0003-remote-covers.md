# ADR 0003 · 远程热链封面与批量内置目录

2026-12-15 采纳。为满足「上千张专辑内置、图片优先」的目标，在保留 20 张逐项授权的本地封面之外，引入**远程热链封面**作为第二类展示方式。

## 背景

20 张手选封面各有文件级许可（Commons / Bandcamp 等），必须逐张核实署名与再分发条件，无法快速扩到上千张。MusicBrainz 元数据是 CC0（可自由再分发），Cover Art Archive（CAA）对每张封面提供稳定热链 URL。多数唱片封面档案馆都以热链方式展示 CAA 图像。

## 决策

- 契约新增 `release.remote`（`{ url, source }`）与 `availability: "remote"`。远程条目 `usage` 为空、`remote` 非空；本地条目反之。两端（Zod + JSON Schema / Python）各自校验这一不变量。
- 封面**热链** `https://coverartarchive.org/release-group/{rg}/front-500`，**不下载、不提交、不转存**到仓库。图像仍留在 CAA / archive.org，遵守「不要把版权不明的封面批量上传 GitHub」。
- 元数据（标题、艺术家、首发年份、发行组 MBID）来自 MusicBrainz，`source` 指向对应 release-group 页，`fetched` 记录核实日期。
- 批量目录以**发行组（release-group）**为粒度：一张专辑作品一条记录，取 CAA 的代表性 front 封面。手选 20 张仍保持发行版本级隔离，二者不混。
- 新增 `pipeline harvest`：按艺术家名查 MBID → 浏览 album 发行组 → 用不跟随重定向的 `probe` 判断 front 是否存在（307=有、404=无）→ 生成远程种子。复用 Client 的缓存、预算、退避与联系信息，断线重跑复用缓存续跑。
- 输出 `data/bulk.json`（元数据 + 热链 URL，可提交）；`build` 在 public / demo 把 `seeds.json` 与 `bulk.json` 合并，personal 不受影响。

## 边界与代价

- CAA 有 front 只表示「存在封面记录」，**不等于获准使用**。因此远程条目标记 `availability: "remote"`，详情页明确写「远程热链，未下载」，不进入 NOTICES 的逐项许可署名（那些仅覆盖本地 `included` 封面）。
- 远程封面不参与离线特征提取（无本地文件可算），色彩视图只覆盖手选 20 张。
- 艺术家名搜索存在消歧风险：取 MusicBrainz 相关性第一名并在报告里记录解析到的名字与 MBID，异常可人工修正名单。

## 后果

- 画廊从 20 张扩到 1000+ 张，代价是远程封面依赖 CAA 在线可用，且无逐项许可署名。
- 若后续要「可再分发」的大规模目录，仍须回到逐项授权的本地封面路径；本决策是可回退的：删除 `data/bulk.json` 即回到手选目录。
