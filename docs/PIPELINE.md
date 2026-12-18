# 目录整理与审核

全部命令从工程根目录执行。以下以 PowerShell 为例。

```powershell
$py = '.\.venv\Scripts\python.exe'
& $py -m pipeline build --dry-run
& $py -m pipeline build --mode demo
& $py -m pipeline build --mode public
& $py -m pipeline validate --mode public
```

| 模式 | 输入与输出 | 边界 |
| --- | --- | --- |
| demo | 固定名单前五项 → workspace/demo | 小规模排错，与公开版相同的授权门禁 |
| public | data/seeds.json + data/bulk.json → workspace/public | 唯一供网页构建的目录，需逐项可展示、可分发、校验和匹配；seeds 为逐项授权本地封面，bulk 为远程热链封面 |
| personal | 自定义 JSON、搜索或 MBID → workspace/personal 或终端 | 网络只在此模式开放。harvest 默认将有效增量合并至 bulk，其他个人结果不进入网页。网页个人图片另存在 IndexedDB |

build 的 dry-run 只在内存验证。联网命令的 dry-run 只显示目标和预算，不发请求。非预演命令写入 workspace/reports/{模式}-{操作}.json，同类报告保留最近一次。validate 复查生成的契约与文件哈希。npm run build 再拒绝多余文件和链接文件。仅在干净环境发布，不把工作目录当托管根目录。

## 有限网络查询

在当前终端设置 SG_CONTACT 为自己的真实项目联系网址或联系邮箱。该值仅加入 User-Agent，不要填 Token。示例搜索使用 MusicBrainz Lucene 语法。结果由人核对，默认最多五项。

```powershell
$env:SG_CONTACT = Read-Host '输入项目联系网址或联系邮箱'
& $py -m pipeline search --mode personal --entity artist --query 'Portishead' --budget 3
& $py -m pipeline search --mode personal --entity release-group --query 'artist:"Portishead" AND releasegroup:"Dummy"' --budget 3
& $py -m pipeline search --mode personal --entity release --query 'artist:"Portishead" AND release:"Dummy"' --budget 3
& $py -m pipeline collect --mode personal --seed data/mbids.json --budget 8
& $py -m pipeline collect --mode personal --seed data/mbids.json --budget 0
```

collect 读取发行 MBID 的 JSON 数组，保序去重。不要传发行组 ID。当前样本仅含 Dummy 的一个版本。读取 MB 核心字段再查 CAA 清单，front 存在记 unverified，缺失记 missing，不下载图片。个人目录输出是候选元数据。每次 collect 只输出本批，不自动累加；历史版本留在工作库里。想合并多批，合并目标数组再跑一次。

单个进程串行运行，间隔至少 1.1 秒。每条网络请求、重试和重定向都消耗预算，默认 6，上限 30。连接和读取超时分别为 5 秒和 15 秒。暂时错误最多尝试三次，按 2 秒和 4 秒退避并增加 1 至 3 秒随机等待，尊重 Retry-After，超过 60 秒就停止等待下次人工重试。不要同时开多个采集进程。每次请求的 200 或 404 结果按 URL 摘要立即缓存，保存解析前的 JSON 结构及取回日期。断网或预算不足重跑同一命令即可复用。--refresh 会绕过本次读取缓存，用于明确要更新的少量目标。缓存没有自动过期；404 也需显式刷新。

## 按艺术家收集发行候选

`releases` 从已核实的艺术家 MBID 逐页浏览 MusicBrainz 发行记录，按发行 MBID 把每一版存成候选。候选保留接口实际返回的字段（标题、发行组、国家、日期、状态、包装、媒介格式等），未知字段保持 null。不自动选版，同一作品组的不同发行不会被合并。不查 CAA、不下载图片；CAA front 只表示有记录，不构成使用许可。

```powershell
$env:SG_CONTACT = Read-Host '输入项目联系网址或联系邮箱'
& $py -m pipeline releases --mode personal --artist '艺术家MBID' --budget 12 --pages 5
& $py -m pipeline releases --mode personal --artist '艺术家MBID' --budget 0
```

- 每页 100 条。`--pages` 限制页数，0 表示直到取完或预算耗尽。请求、重试和重定向的计数与间隔和 search / collect 相同。
- 候选批写入 workspace/batches/releases-{艺术家}-{UTC时间戳}.json，每次运行生成新文件，不覆盖旧批次。最新摘要写在 workspace/reports/personal-releases.json，含 status、stop、failed、unprocessed、duplicates 与请求计数。
- 停止原因可核对：exhausted 取完全部页；pages 达到页数上限；budget 在某一页耗尽；error 某页三次重试后失败（503、超时或响应异常）。failed 逐项记录失败页偏移与原因，unprocessed 记录因中断从未请求的页。
- 中断续跑：直接重跑同一条命令。已成功的页命中缓存不再发请求，只补失败与未处理页；`--budget 0` 只读缓存，可离线复查已完成批次。续跑结果写进新的批次文件，旧批次保留。
- `select` 是离线审阅工具，不联网。列出批次并对照目录标记「已收录 / 同组 / 新」，勾选后生成 collect 用的 MBID 数组。`--out` 只允许写进 workspace，且拒绝 workspace/public 和 workspace/demo；候选永远不会自动进入 seeds.json 或构建输出。

```powershell
& $py -m pipeline select --batch workspace/batches/releases-某艺术家-最新时间戳.json --compare
& $py -m pipeline select --batch workspace/batches/releases-某艺术家-最新时间戳.json --pick 0 2 5 --out workspace/候选.json
& $py -m pipeline select --batch workspace/batches/releases-某艺术家-最新时间戳.json --pick 0 2 5
```

- `--pick` 是零基序号，重复或无效序号会报错，去重后按勾选顺序输出。不带 `--out` 时只把数组打到终端，可直接重定向。`--dry-run` 只显示不写文件。select 不写报告文件，`--out` 的种子文件和终端清单就是记录。
- 把生成的种子文件交给 `collect` 精确复核，人工审核通过后才按下一节进入 data/seeds.json。

## 批量采集与补缺

```powershell
$env:SG_CONTACT = 'https://github.com/3tea-1heart/Sleeve_Garden'
& $py -m pipeline harvest --mode personal --fill-gaps --quota 30 --per-artist 2 --dry-run
& $py -m pipeline harvest --mode personal --fill-gaps --quota 30 --per-artist 2
& $py -m pipeline harvest --mode personal --resume workspace/reports/harvest.json --quota 30 --per-artist 2
& $py -m pipeline harvest --mode personal --quota 0 --out workspace/cache-only.json
& $py -m pipeline build
& $py -m pipeline validate
& $py -m pipeline history --id all-one
```

- 名单使用 data/artists.json。优先 artistMbid，其次 wikidata（如 Q7346），最后才是名称查询。名称仅接受未截断的唯一精确匹配。不接受相关性第一项。既有 84 个固定 ID 无需名称搜索。扩充已有艺术家时去掉 --fill-gaps。
- harvest 默认自动合并到 data/bulk.json，无人工选择。使用私人名单请显式加 --out workspace/某文件.json，仅写候选。--out 结果仅为当前增量，完整历史批次存 workspace/batches。只有 harvest 有此自动合并行为，releases 的版本比较和选择命令不变。
- quota 默认 30，上限 300。0 表示只读缓存，仍可能合并，预演用 --dry-run。--limit 和 --per-artist 只数本次新增发行组，0 表示不限条数，仍受请求预算限制。按组跳过已收录项。缓存按完整 URL 区分，404 也缓存。--refresh 仅适合小名单刷新，不能用它更新已入库键。
- 读取 workspace/reports/harvest.json 或带时间戳报告。complete 表示本次名单遍历完成，limited 表示达到指定上限。partial 或 failed 返回非零，已通过校验的新增项仍可构建。rejected 表示合并失败。核对 before + merged = after、sha256、requests、searchRequests、busyResponses、cacheHits 和逐人 stop。报告里的 withCover 仅指 CAA 200 或重定向线索。
- --resume 读取指定报告的 retry 名单，优先之前未轮到的对象。它重新应用本次参数及预算，复用已缓存分页和探测，不恢复过期的 HTTP 会话。若进程在报告写入前被中断，重跑原命令。三次连续暂时故障后本轮暂停访问对应主机，仍允许读缓存。服务繁忙时等待后再试，不循环轰炸。网站默认按需加载，CI 不采集。
- history --id 使用 SQLite history 的内容摘要与首次发现时间，current 表示对应模式当前快照。相同内容重复导入不新增历史。它不保存每次切换的时间线。需要恢复旧数据时比较 Git 对应版本和摘要，再生成目录。

## 离线视觉特征

`features` 不联网，只用传统色彩统计处理有权使用的封面。读取 data/seeds.json、data/rights.json 和 data/covers，仅对 process 为 true 的图提取特征并核对 SHA-256，输出 workspace/features.json，报告在 workspace/reports/features.json。

```powershell
& $py -m pipeline features
& $py -m pipeline features --dry-run
```

- hsv-v1 包含：HSV 均值（色相取圆均值）、量化主色前五、12×3×3 直方图和 3×3 亮度分区；分析使用最长边 64 像素的缩放样本，不改动原图。
- 特征按 artworkId 对应目录里的 artwork.id，同时记录 sha256 和 algorithmVersion，任一变化即失效。checksum 不符直接报错，不会写入错误特征。
- 不用机器学习，与 ml 权限开关无关；ml=true 的图也不会被本管线处理，除非 process 也为 true。独立的 workspace/features.json 是离线分析产物；同时 public / demo 的 build 会把特征内嵌进各自的 catalog.json（features 字段），供网页色彩探索使用。personal 目录不含特征。
- 特征与目录的对应由契约强制：Python 和 TypeScript 各自校验特征 id 唯一、artworkId 必须指向已包含的封面，缺特征的封面只是不参与色彩排序，不影响展示。
- 网页「色彩」视图实现颜色检索（色相圆距离加饱和度、明度欧氏距离）与按平均色相渐变排序；近邻索引与质量评估留待后续。

## 新增可公开的专辑

1. 检查艺术家、标题、版本、发行国家、时间和来源。先在 workspace 下写自用 JSON，格式参考 data/seeds.json。每项至少包含 id、group、artist、title、source、fetched。链接必须 HTTPS，日期为 YYYY-MM-DD。不要用作品封面文件创建日补发行日。
2. id 是小写字母、数字和短横线组成的永久键。不同发行使用不同 id，同作品沿用 group，必要时指定统一 groupTitle、firstDate。mbid、groupMbid、artistMbid 可留空。只有明确辨识出同名不同人时才需显式区分 artistId。
3. 没有明确许可时省略 cover，得到缺图条目。公开展示用图须逐张复核作品说明、作者、授权版本、署名要求和再分发条件，保留证据 URL 与日期。禁止仅凭 CAA 可访问就添加。把有许可的图片放入 data/covers，文件名为小写规范名并以 .jpg、.png 或 .webp 结尾。
4. 复制 data/rights.json 的相邻结构，记录 file、creator、license、url、fetched、sha256 和四个开关。PowerShell 可用 `(Get-FileHash -Algorithm SHA256 -LiteralPath 'data/covers/all-one.jpg').Hash.ToLowerInvariant()`。由种子 cover 指向该记录。展示与分发必须 true；process 另行判定；ml 当前必须 false。未知许可默认不放行。若有改编，先把相应变更声明和授权加入署名生成器。
5. 运行 `& $py -m pipeline build --mode personal --seed workspace/候选.json` 预查。授权通过后才纳入 data/seeds.json；更新后重跑公开 build、validate、npm 测试和生产构建。用浏览器查阅详情、图片和 NOTICES.txt。替换或下架时保留原条目 ID，可移除 cover 引用，移走无权公开的源文件，再重建和复查。

现有清单的日期、作者和许可可从两个 JSON 的 source、url 核对。首次批量导入来自手工核验的本地图片；重新构建无需访问 Commons。没有自动从网络大批下载图片的命令。
