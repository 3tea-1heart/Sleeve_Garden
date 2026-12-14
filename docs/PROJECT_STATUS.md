# 本轮交付 · 2026-12-15 · 第六轮

## 范围与现状

基线沿用前五轮。本轮完成两件事：**3566 张内置专辑**与**封面对决**，并把仓库准备好对外发布。

公开目录从 20 条发行记录扩到 20 张逐项授权封面 + 3546 张远程热链封面（data/bulk.json）。远程封面热链 Cover Art Archive 的 `front-500`，不下载、不转存、不进 NOTICES 逐项署名；元数据来自 MusicBrainz（CC0），`source` 指向发行组页、`fetched` 记录核实日期。粒度是发行组（一张专辑作品一条），手选 20 张仍保持发行版本级隔离（Capturas del Único Camino 两版独立）。详见 [ADR 0003](adr/0003-remote-covers.md)。

新增「封面对决」：随机两张封面、凭直觉选择、跳过、撤销、本地 Elo 排行榜，原始选择记录存 IndexedDB（judgments 表）并纳入个人备份导出。

采集名单 84 位艺术家、12 个流派；本轮最终有 63 位有专辑、21 位因搜索 503 重试耗尽或名称未命中而跳过（记录在 workspace/reports/harvest.json 的 failed 字段，可续跑补齐）。

[架构](ARCHITECTURE.md) · [可行性](FEASIBILITY.md) · [调研](REFERENCES.md) · [数据操作](PIPELINE.md) · [决策一](adr/0001-local-first.md) · [决策二](adr/0002-provenance.md) · [决策三](adr/0003-remote-covers.md)。

## 验收

根目录本地运行；真实网络采集只在 harvest（personal 模式）发起，其余全部离线。远程封面在浏览器与 e2e 中以 mock 验证，真实 CAA 热链在采集时用 `probe` 实测。

| 运行项 | 本地结果 |
| --- | --- |
| python -m pytest -q | 30 通过。新增 harvest 离线验收（两页含重复与同组不同发行仍保留两版、503/预算用尽续跑、预算 0 只用缓存）、远程封面只允许热链 coverartarchive.org、本地+远程合并构建与特征隔离 |
| python -m pipeline harvest（真实网络） | 采集 84 位艺术家 → 上千张发行组；probe 判断 CAA front，报告在 workspace/reports/harvest.json |
| python -m pipeline build / validate --mode public | 通过，catalog.json 含 20 条本地特征 + 3546 条远程条目（共 3566 条发行记录） |
| npm run schema:check 与 npm test | 契约一致；Vitest 8 通过（新增 Elo 期望/回放、判断存取与撤销、特征数量随 usage 计数） |
| npm run build | 公共校验通过，构建成功 |
| npm run e2e | 桌面与移动各 8 通过（3 项合成性能测试按 SG_PERF 可选跳过）；远程封面统一 mock，分页感知断言，回顶按钮按移动端滚动特性校验 |

## 性能记录

上千张封面分页渲染（每页 80），首屏只加载第一页，懒加载远程封面；排序与筛选在内存完成。色彩视图只对 20 张有离线特征的封面排序，避免对远程封面做无意义排序。

## 限制和下轮

- 远程封面依赖 CAA 在线可用，且无逐项许可署名（`availability: "remote"`）；要「可再分发」的大规模目录仍须回到逐项授权本地封面路径。艺术家名搜索取相关性第一名，异常需人工核对名单。
- 远程封面不参与色彩排序与离线特征（无本地文件可算）。M5 私人展厅仍未实现；M6 近邻图、M7 视觉宇宙、M8 同步待后续。
- 下一轮建议：私人展厅（Exhibition）、或为远程封面建立「按需下载 + 授权复核」的精选子集。
