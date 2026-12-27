# 工程设计

[客户端决策](adr/0005-portable-clients.md) 记录了本机壳和站点的资源边界。Rooms.tsx 负责展厅编辑与展示，library.ts 负责展厅校验、持久化、跨表清理和备份。展品引用稳定目录 ID。

## 最小交付

先让人看见图，再决定是否读标题、寻找音乐或留下笔记。画廊主界面只提供浏览、筛选和收藏所需操作。详情按发行版本展示，不在前端向音乐平台发起后台请求。个人数据由用户主动备份。

## 依赖方向

1. data/seeds.json 手选发行记录，按 cover 关联 rights.json，实际文件在 data/covers。艺术家与组可复用；同名不同人用显式 artistId 区分。多方署名尚可作为整条署名保存。
2. pipeline/sources.py 将查询和精确 lookup 分开。优先名单中的 MBID 或 Wikidata 关系，歧义进入重试队列。原始 JSON 按请求地址摘要缓存，缺图、权限未知分开表示。联网只在 personal 开放。growth.py 先留存本机批次，再验证并增量合并发行组，详见 [ADR 0004](adr/0004-incremental-growth.md)。
3. pipeline/catalog.py 按发行 ID 验证、核对 SHA-256、更新 SQLite。history 用 (id, hash) 保留变化，snapshot 用 (mode, pos) 还原顺序。换模式不会改写另一份快照。单写进程。导出只取当前模式快照。
4. Zod 生成 JSON Schema 2020-12。两个运行时再检查记录唯一性与封面状态。ReleaseGroup 表示作品组，Release 指具体版本或仍待补全的档案项。发行日期不替代首发日期。ArtworkUsage 标明正面，Artwork 保存图像、来源、创作者、许可。Source 有链接与取回日，未知事实用 null。
5. 站点同源读静态文件，IndexedDB 按版本 ID 保存 CollectionEntry。个人图片和导入文件不回写公共目录。生产端不需要 Python、SQLite 服务或账号。

## 封面接力

`app/src/course.ts` 在打开游戏时建立有向图，版本为 `hsv-v1/golf-1`。校验图源处理许可、文件和摘要。相同图像按摘要合并，发行 ID 最小的作为代表。按 ID 排序取前 256 张。每张只连接最近的四张，等距按 ID 决定顺序。距离取 60% HSV 距离与 40% 归一化直方图的 Hellinger 距离。色相沿圆周计算，并按两图较低的饱和度降低权重。

广度优先搜索生成可达题目，优先三到六步。提示从当前位置重新搜索，绕开已访问的节点。手动保存后仅将路线写成已有 Exhibition 记录，不改目录契约，不上传对局。暂不跨设备恢复未完成的行程。

## 后续接口约定（设计，尚未实现）

- VisualFeature 按 artworkId、sha256、algorithmVersion 失效。hsv-v1 已端到端实现：pipeline/features.py 离线提取（HSV 圆均值、量化主色、直方图、亮度分区），只处理 process=true 的图，public / demo build 内嵌进 catalog.json，网页按颜色检索与色相渐变排序。构图与语义特征、近邻索引待后续。处理与 ML 各自有权限开关。
- 索引按 metric、version、artworkId 返回至多 k 个邻点和距离。只下发稀疏邻接分片。二维视图单独下载预计算坐标。Journey 持有稳定 ID、图版本、起止和有序的访问 ID。
- Exhibition 存标题、说明、背景与有序的 usageId 和注释。Judgment 是带时间、候选 ID、选择或跳过的原始事件；当前撤销删除末次事件，排行按时间及 ID 重放。成就与偏好也可从本地事件派生。
- 可选同步另设用户同意和冲突处理边界。未授权数据不进入这些流程。
