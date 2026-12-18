# 2026-12-19 · 0.2.0 跨平台复验

[源码提交 d659a15](https://github.com/3tea-1heart/Sleeve_Garden/commit/d659a154e87f2bda896495e44330dc3734ca1d26) 与本地通过测试的版本文件树一致。[GitHub Actions](https://github.com/3tea-1heart/Sleeve_Garden/actions/runs/50349561823) 在 Ubuntu 从头安装、构建和验证了 3,777 条公开目录记录。Windows 本地与 Ubuntu 各通过 40 项 pytest、11 项 Vitest、26 项 Playwright。浏览器测试覆盖仓库子路径、桌面和移动视口，远程图使用模拟响应。

已逐字节比对运行中 Windows EXE 提供的文件、预览 ZIP 与 Android APK 中的 116 项站点资源。本机校验清单位于 `workspace/releases/SHA256SUMS.txt`。安装包和签名材料未提交。Android 真机测试和 Pages 发布仍待完成。

# 2026-12-17 · 0.2.0 私人展厅及本机客户端

已实现多展厅、每张注释、标题前言、显示与编辑、背景和列数设置、拖动与移动按钮、导入导出。旧版数据库升级保留收藏。色彩发现可收窄至最相近的 12 张。沿用 3777 条目录，110 个本地图。

- Windows 本机通过 40 项 pytest、11 项 Vitest、26 项 Playwright，包含数据库升级、两个展厅的排序与刷新、导出以及 100/1000/10000 合成记录。schema:check、build、validate 均通过。
- 桌面拖动初次失败后，改用松手位置并用同排把手进行实际鼠标操作复测。移动模拟用箭头换序，未实测手机触摸拖动。
- Windows EXE 通过内嵌资源回环测试。实际启动后对 15 种 Chrome 视口检查无横向溢出，110 张本地封面解码，抽查 ORANGE 远程图 500×500。APK 通过 v2/v3 签名验证、对齐检查、清单和内嵌资源比对。未在手机或 Android 模拟器上安装，文件选择、手势、软键盘与 WebView 兼容性需要真机验收。未发布 Pages。
- 构建入口与注意事项见 [CLIENTS.md](CLIENTS.md)。下一步先做 Android 真机验证，再推进近邻图与可达性测试。下文记录历史批次。

# 2026-12-15 · 全量试用版验收

直接访问 http://127.0.0.1:5173/ 。源码启动见 [README](../README.md)。本机试用包在 workspace/releases/Sleeve-Garden-preview.zip，先解压后运行，需 Node 24。个人收藏和本地缓存不在包内。

## 数据结果

| 指标 | 交接时 | 当前 |
| --- | ---: | ---: |
| 本地封面文件 | 20 | 110 |
| 仅 CAA 引用的发行组 | 3546 | 3667 |
| 目录记录合计 | 3566 | 3777 |

发行组和发行版本粒度不同。不能把总数当作独立专辑数或可离线图片数。84 个名单 ID 均有代表记录，未穷尽作品。补录 Fishmans 21、少年ナイフ 28、幾何学模様 7、坂本龍一 28。可搜日文别名。新增 90 张 Bump Foot 缩略图中日本独立相关 39 张（含合作），风格标签电子 62、实验 20、环境 8。18 张另有美术署名，余 72 张没有独立美术署名。使用依据是发行页所列 CC BY-NC-SA 4.0 与封面下载，非另行取得逐图授权。参考 [署名表](CREDITS.md)。

补全 All One、Echoes From Forgotten Hearts、On the Northline 的数字版本日期、地区、版本和关联 ID。Binta 只补艺术家与发行组，2018 数字版不替换 2016 原记录。补 Blu-Escape 年份与 Capturas 英国版日期。未核实的其余字段留空。风格为检索标签，MusicBrainz 中的浏览艺术家也可能只是合作一方。

## 真实运行证据

- [交接差异](HANDOFF.md) 与 [采集策略](adr/0004-incremental-growth.md)。依据 [MusicBrainz 请求规范](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting) 控制请求。简短探针间隔约 3 秒，Fishmans 搜索和 Brian Eno 发行组浏览成功，数个搜索及一次按 ID 查询返回 503。无法仅凭 busy 断定是 IP、服务压力还是其他网关限制。
- 日本方向首批 33 次请求，首次 503 重试恢复。零预算重放 32 个缓存命中，追加 24 组。第二批 69 次请求后，运行中的旧进程遇到空作者导致校验前失败，目录未变。修复后用 77 个缓存命中零请求恢复 60 组。
- 扩充其余艺术家，连续失败暂停主机，首轮新增 0，换批新增 3。随后 fill-gaps 52 次请求含 11 次 503，成功新增 26 组，报告 partial。resume 仅跑剩余 4 人，14 次请求含 1 次 503，新增 8 组。两批均未发出名称搜索。最后零预算补缺新增 0，合并前后 SHA-256 相同。3667 个发行组键唯一，本机全部成功探测都有目录引用。保留私有批次及版本化报告。
- Python build、validate、features 与 history 实跑。all-one 本机可查 3 个不同内容版本。40 项 pytest、schema:check、10 项 Vitest 通过。生产子路径 /Sleeve_Garden/ 与相对路径分开验证。桌面和手机模拟采用系统 Chrome，远程图片在自动测试里用 Mock。另用真浏览器解码全部 110 个本地图和 Fishmans ORANGE 的 500×500 远程图。15 个宽度 320–1366 无横向页面溢出。100、1000、10000 条合成目录各渲染首屏 80 项。
- 移动端曾复现长标题导致排名按钮点击被遮挡。修正对决布局后重测。具体执行结果见变更记录。

## 边界与优先事项

CI 构建不联网抓目录。未推送、未发布 Pages，未测 Firefox、WebKit、真实手机与存储耗尽。尚未对远程图片逐项做权限与网络验证。建议下一轮优先保留完整合作署名，区分专辑、合辑和现场录音，建立增量更新差异预览。暂不引入后台服务。