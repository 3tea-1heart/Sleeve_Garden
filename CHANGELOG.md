# 更新记录

## 2026-12-17 · 0.2.0

- 增加多展厅、拖动与按钮排序、展品注释、背景与列数。IndexedDB 升至 v4，JSON 备份兼容旧输入，移除本地图片会清理展厅引用。
- 颜色目标可限制到距离最近的 12 张。新增桌面和移动端回归用例。
- 增加回环地址 Windows EXE 和 Android WebView APK 构建工具及本机签名校验。

## 2026-12-15 · 全量试用与增量恢复

- 保留原始 3546 组，新增 121 组、90 张本地图片。共 3777 条，全部 84 个名单 ID 有记录。发行组引用和本地封面分开统计。
- 固定艺术家 ID，支持 Wikidata、补缺、暂停与重试队列。首次保存批次，校验后追加，提供内容历史。修正对决导入丢失、时间重放、筛选与手机点击问题。
- 本机验证通过 40 项 pytest、10 项 Vitest、24 项 Playwright，另重复 5 轮手机对决。10000 条合成数据桌面首屏 681 ms、手机模拟 707 ms，均 80 个节点，单轮观测。两个生产路径均通过构建。打包后解压，Chrome 实测查看、收藏和刷新恢复。未部署。
- 详见 [交接核验](docs/HANDOFF.md)、[本轮状态](docs/PROJECT_STATUS.md) 和 [采集命令](docs/PIPELINE.md)。


## 2026-12-15 · 第六轮 · 上千张内置专辑与封面对决

- 契约新增 `release.remote` 与 `availability: "remote"`：远程封面热链 Cover Art Archive（`front-500`），不下载、不转存、不进 NOTICES 逐项署名；本地 `included` 封面不变。Zod / JSON Schema / Python 三端校验同一不变量（见 [ADR 0003](docs/adr/0003-remote-covers.md)）。
- 新增 `python -m pipeline harvest`：读 data/artists.json（84 位艺术家、12 流派），查 MBID → 浏览 album 发行组 → 用不跟随重定向的 `probe`（307=有 / 404=无）判断 front → 生成远程种子写 data/bulk.json。支持 `--quota`、`--limit`、`--per-artist`，复用 Client 缓存/预算/退避，缓存缺失的艺术家跳过并记入报告 `failed`、不中断后续，断线重跑续跑。
- 本轮采集 3546 张远程封面（+20 张本地 = 3566 条发行记录）。84 位艺术家中 63 位有专辑、21 位因搜索 503 重试耗尽或名称未命中而跳过，可续跑补齐；报告在 workspace/reports/harvest.json。空的首发日期规范为 null。
- public / demo 的 build 合并 data/seeds.json 与 data/bulk.json，personal 不受影响；远程封面不参与离线色彩特征，色彩视图只保留有特征的封面。
- 新增「封面对决」：随机两张封面、凭直觉选择、跳过、撤销、本地 Elo 排行榜，原始选择记录存 IndexedDB（judgments 表）并纳入个人备份。
- 测试：Python 从 25 增至 33（harvest 离线验收、远程封面校验、本地+远程合并、每艺术家上限、缓存缺口跳过、空日期归一）；Vitest 从 6 增至 8（Elo 与判断存取）；e2e 新增封面对决，统一 mock 远程封面、分页感知断言、移动端回顶按滚动特性校验。

## 2026-12-15 · 第五轮 · 网页色彩探索（M4 完成）

- VisualFeature 进入公共契约（app/src/model.ts），schema 重新生成；Python 与 TypeScript 各自校验特征 id 唯一且 artworkId 指向已包含封面。
- public / demo 的 build 把 hsv-v1 特征内嵌进 catalog.json，personal 目录不含特征；demo 切片移入 build() 保证特征与目录一致。
- 新增「色彩」视图：按平均色相渐变排序 + 顶部色带快速跳转，取色器按色彩距离重排画廊，详情页显示主色色块与 HSV 数值。搜索与筛选在色彩视图内继续生效。
- Python 测试从 24 增至 25，Vitest 6 通过（新增颜色工具与特征契约校验），e2e 从 18 增至 20（新增色彩 spec，桌面与移动均验证排序、取色、详情与无横向溢出）。

## 2026-12-15 · 第四轮 · 离线视觉特征（M4 第一步）

- 新增 pipeline/features.py：hsv-v1 传统色彩特征（HSV 圆均值、量化主色前五、12×3×3 直方图、3×3 亮度分区），不联网、不用机器学习。
- 新增 `python -m pipeline features`：只处理 process=true 的授权封面并核对 SHA-256，输出 workspace/features.json；checksum 不符直接报错。
- 颜色检索（色相圆距离 + 饱和度/明度欧氏距离）与渐变排序（按平均色相）实现并有测试覆盖。
- 新增 Pillow 依赖（固定 13.0.0）。Python 测试从 18 增至 24，真实 20 张封面全部提取通过；前端 schema、Vitest、构建与 18 项 e2e 回归通过。

## 2026-12-15 · 第三轮 · 候选审阅与勾选衔接

- 新增 `python -m pipeline select`：离线审阅候选批次，`--compare` 对照目录标记已收录 / 同组 / 新，`--pick` 勾选并生成 collect 用的 MBID 数组，重复与无效序号报错，去重后按勾选顺序输出。
- `--out` 只允许写进 workspace，拒绝 workspace/public 与 workspace/demo；dry-run 不写文件。候选仍不会自动进入 seeds.json 或构建输出。
- personal 链路完整：按艺术家查发行 → 候选批次 → 勾选 → collect 复核 → 人工审核进目录。
- 测试从 15 增至 18，全部离线假数据验收；前端 schema、Vitest、构建与 18 项 e2e 回归通过。

## 2026-12-15 · 第二轮 · personal 按艺术家采集与续跑

- 新增 `python -m pipeline releases`：从已核实的艺术家 MBID 逐页浏览 MusicBrainz 发行记录，按发行 MBID 去重保存候选，同组不同发行不合并，未知字段保持 null，不自动选版。
- 中断续跑：失败页保留已成功候选，failed 与 unprocessed 分开记录，重跑同一命令复用缓存补齐，`--budget 0` 只读缓存。
- 批次写入 workspace/batches（时间戳命名、不覆盖），摘要报告在 workspace/reports/personal-releases.json，停止原因可核对。
- 边界不变：联网只在 personal，候选不进 data/seeds.json 或 workspace/public，不查 CAA、不下载图片。
- 测试从 8 增至 15，全部离线假数据验收；前端 schema、Vitest、构建与 18 项 e2e 回归通过。

## 0.1.0 · 2026-12-15 · 首次本地交付

- 调研七个参考项目和接口，记录实测 503、版本与缺图行为。
- 新增 20 条逐项署名记录、独立封面许可和两个版本的可比样本。
- 新增 JSON → Python → SQLite → 静态 JSON 构建，受限 MusicBrainz / CAA 适配器及报告。
- 新增画廊、档案、组合筛选、随机发现、私藏、个人导入、备份合并及三种显示方式。
- 增加浏览器迁移测试、故障测试、隔离性能样本和手动触发的 Pages 工作流。尚未发布网络版本。
