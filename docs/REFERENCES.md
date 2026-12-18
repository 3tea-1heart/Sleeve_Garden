# 参考项目调查 · 2026-12-15

2026-12-17 再访。Cov’Heart’s 的展览思路与 Topsters 的手动排列启发了本地策展，代码独立实现。Bruno 首页依赖脚本，Album UI 本轮无法直接读取，沿用上轮调研记录。未引入新平台数据或模型。

| 项目与依据 | 交互、设计和来源 | 工程取舍 |
| --- | --- | --- |
| [Bruno Imbrizi · covers](https://covers.brunoimbrizi.com/) | 密集图像、从一张图进入相似封面。检索到的自述提到颜色与风格六种指标、DINOv2、CSD、DreamSim，来源 MB、Spotify、Discogs。动态首页的纯文本抓取为空。 | 学习图像优先和分指标思路，保留小规模离线近邻接口。未证实整站源码许可，不取其数据或模型。 |
| [Cov’Heart’s Gallery](https://covheartsgallery.com/en) · [法律说明](https://covheartsgallery.com/en/legal) | 以美术馆组织评分、策展和挑战，评价对象为视觉作品。Deezer 和 Apple 目录，试听跳到平台搜索，版权归权利人。 | 收藏绑定版本，策展留到 M5。只构造用户点击才打开的平台搜索链接。 |
| [Album UI](https://albumui.design/) | 手选目录、色值搜索、色板复制、个人集合。页面未说明完整数据接口和封面再利用许可。 | 用筛选和留白控制信息密度，M4 再接可处理图片。 |
| [Album Art](https://albumart.org/about) | 搜索先行、版本历史、前后封和册页。Apple Music、Deezer、CAA。 | 将版本、图片和使用位置拆开。可下载不代表可转发。 |
| [Topsters Classic](https://github.com/irolinski/topsters-classic) | 核对 README 和 package.json，React、Vite、Last.fm、html2canvas、react-draggable。点选自动前进、可调版式和导出。 | 检查时根目录与说明未见明确开源授权，按 [GitHub 默认版权说明](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository) 不复制代码。移动端点选是未来拖拽的补充。 |
| [MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API) 与 [CAA](https://musicbrainz.org/doc/Cover_Art_Archive/API) | 编辑型数据库和扫描件档案，支持实体检索和版本绑定。 | 探针与使用边界见 [可行性](FEASIBILITY.md)。 |

候选项目均未取得直接复用整站实现或图库的明确许可。仅采用独立依赖及其各自许可，如 React、Vite、Zod 的 MIT 和 Dexie 的 Apache-2.0。余像本地工程根许可为 MIT，只参考本地优先和视觉节奏，未移植其图片。未接入 Last.fm、Apple、Deezer、Discogs 等 API，若加入需逐家复核密钥、缓存、展示条款。[Spotify 政策 III.14](https://developer.spotify.com/policy) 限制自动采集和模型输入，故不将该平台内容接入流水线。
