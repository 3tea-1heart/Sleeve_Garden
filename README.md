# Sleeve Garden · 唱片封面的分岔花园

## 封面接力 · Cover Golf

在「色彩」里点「封面接力」。从左边的唱片走到右边的唱片，每次只能选一张相邻封面。点「提示一步」查看当前还能走通的路线。走进死路可以退回，抵达后能把整条路线存为私人展厅，再去写注释。点封面或足迹可查看唱片档案。

每局沿用打开时的筛选，最多选取 256 张有处理许可和本地特征的不同封面。只使用已有色彩数据，远程预览和私人导入图不参赛。未保存的对局会在关闭时结束。

## 0.2 · 私人展厅与本机客户端

点「展厅 → 新建展厅」，搜索或从收藏中选取封面，拖动把手或使用箭头编排，保存展厅标题、前言、注释、列数和底色。导出 JSON 会携带全部展厅。旧备份可以继续导入。进入「色彩」选定目标颜色后，打开「最接近的 12 张」，随机发现将只从当前筛选后的相近封面抽取。

[Windows 单文件与 Android APK 使用、构建和签名说明](docs/CLIENTS.md) · [客户端架构](docs/adr/0005-portable-clients.md)。客户端构建产物保存在本机 workspace/releases，仓库只跟踪源码及公共目录。

从一张封面走进一张专辑。浏览小型图像档案、随机发现音乐、保存私藏、写下判断并带走自己的数据。

本机试用版共 3777 条目录记录。110 张封面随包提供，3667 条发行组使用 CAA 远程预览。全部目录默认开放，点「本地封面」只看内置和自己导入的图。搜索 `Bump Foot 日本独立`、`postom` 或 `Fishmans ORANGE` 试试。无需注册。远程图片和外部平台链接需要联网。

已打包时可解压 workspace/releases/Sleeve-Garden-preview.zip 并双击 Start-Garden.cmd，需 Node.js 24。如本机服务已运行，直接访问 [本机画廊](http://127.0.0.1:5173/)。重新打包请先 build 和 validate，再运行以下命令。

```powershell
$env:PAGES_BASE='./'
npm --prefix app run build
.\.venv\Scripts\python.exe -m pipeline.package
```

![本地 Chrome 实拍的浅色画廊](docs/gallery.png)

[截图中的原作、作者和图片授权](docs/CREDITS.md) · [手机画廊截图](docs/mobile.png)

## 在这台 Windows 电脑上打开

已准备好依赖和目录时，双击根目录下的 `Start-Garden.cmd`。如果服务已经运行，直接访问 [本机画廊](http://127.0.0.1:5173/)。保持服务窗口开启，结束时按 Ctrl+C。也可以在工程根目录运行以下命令。

```powershell
npm --prefix app run dev
```

请一直使用同一个浏览器和地址。localhost、127.0.0.1、不同端口及线上网址各有独立的站点存储。切换地址请先备份。不要直接双击 dist/index.html，浏览器读取 JSON 需要静态 HTTP 服务。

## 新检出环境

使用 Node 24、npm、Python 3.12。在仓库根目录使用 PowerShell。已安装标准 Python 的环境也可用 python -m venv .venv 和 pip。

```powershell
uv venv --python 3.12 .venv
uv pip install --python .venv\Scripts\python.exe -r pipeline/requirements.txt
npm ci --prefix app
.\.venv\Scripts\python.exe -m pipeline build
.\.venv\Scripts\python.exe -m pipeline validate
npm --prefix app run dev
```

macOS 或 Linux 将解释器路径换为 .venv/bin/python。公共目录来自仓库内的小样本，装好工具后可离线重建。

## 第一次逛

- 点一张封面打开档案，查看图片作者、图源、许可和已核实的发行资料。Apple Music 和 YouTube Music 按标题和音乐人打开外部搜索，可能有同名结果。部分发行资料直接通向 Bandcamp。
- 按 / 聚焦搜索。试搜 `anache`，两版 Capturas del Único Camino 分别展示 2014 年阿根廷版和 2016 年英国磁带版。点详情里的版本链接来回切换。
- 「筛选」可以组合流派、年代和个人标签。「随机发现」只从当前结果抽取，点「再发现一张」避开刚才那一版。打乱改变顺序，滑杆调整尺寸，T 隐藏题签。沉浸模式用右上角按钮或 Esc 退出。
- 点爱心立即收藏或取消。详情的封面评分、标签和笔记需要点「保存记录」。点击同一星数可清除评分。取消收藏保留这些记录。
- 「色彩」视图按平均色相把封面排成渐变，顶部色带可点击直达；用取色器选一种颜色，画廊就按色彩距离重新排序。详情页显示主色色块与 HSV 数值。特征离线计算，仅来自允许处理的公开封面（远程热链封面不参与色彩排序）。
- 「对决」随机亮出两张封面，凭直觉选一张，本地 Elo 排行榜会更新并保存原始选择记录，可撤销、可跳过。排行榜条目可点开档案。
- 「导入与备份」可以添加有权使用的本地封面。支持 JPEG、PNG、WebP，每张最多 4 MiB 和 2500 万像素。专辑名必填。详情页可二次确认移除本地条目及其记录。
- 导出 JSON 包含收藏、评分、标签、笔记、原始对决事件、更新时间和个人图片原始内容，未加密。不要把备份提交到仓库。导入前先校验文件和图片，用户确认合并后同 ID 以导入值为准，其他 ID 保留。公共图像不随备份复制。清站点数据、隐私窗口关闭或存储回收都有丢失风险。

## 数据和扩展

详见 [整理说明](docs/PIPELINE.md)。最短操作是把已核验的图片放进 data/covers，更新 data/rights.json 和 data/seeds.json，执行 build 及 validate。设置 SG_CONTACT 后运行 `python -m pipeline harvest --mode personal --quota 30 --per-artist 2`，按组自动增量写入 data/bulk.json。完成后重新 build 和 validate。仅自用请选择网页导入，或把自定义 JSON 放在 workspace 下并用 personal 模式运行。切勿把个人数据放入 workspace/public。

- app/src/model.ts 是公共契约，改动后运行 npm --prefix app run schema 并复核 schemas/catalog.schema.json。Python 和 TypeScript 对同一批导出数据运行测试。
- app/src/gallery.ts 处理筛选、打乱和显示映射，library.ts 管本地迁移与备份，Panels.tsx 管详情和导入，main.tsx 管导航与画廊。
- pipeline/sources.py 负责有界网络访问。新来源先输出本地候选记录，审核后经 catalog.py 写入和导出。新增算法的输入、版本与权限约定见 [架构](docs/ARCHITECTURE.md)。
- pipeline/features.py 离线计算已授权封面的 hsv-v1 色彩特征（`python -m pipeline features` → workspace/features.json），支持颜色检索与渐变排序。
- [调研](docs/REFERENCES.md) · [可行性](docs/FEASIBILITY.md) · [本轮状态](docs/PROJECT_STATUS.md) · [路线](ROADMAP.md) · [变更](CHANGELOG.md)。

## 测试和构建

```powershell
.\.venv\Scripts\python.exe -m pytest -q
npm --prefix app run schema:check
npm --prefix app test
$env:PAGES_BASE = '/Sleeve_Garden/'
$env:SG_BROWSER = 'chrome'
$env:SG_PERF = '1'
npm --prefix app run build
npm --prefix app run e2e
```

这里使用电脑上的 Chrome。没有 Chrome 时，在 app 目录运行 npx playwright install chromium 并取消 SG_BROWSER 环境变量。SG_PERF=1 开启隔离的合成目录测试。e2e 自动在 4189 端口预览已构建文件。无需准备真实网络或凭据。只运行普通构建时可省略 PAGES_BASE，默认用相对路径。生成物在 app/dist。

## GitHub Pages

工作流 .github/workflows/pages.yml 对 main 推送和 PR 自动做离线目录构建、单元测试和 Chromium 浏览器测试。远端发布需要有仓库权限。将仓库 Settings → Pages 的 Source 设为 GitHub Actions，在 Actions 手动运行该工作流，选择 main 并勾选 publish。只有验证成功后才会上传 app/dist。默认按项目站点 /仓库名/ 配置。若使用根域名，应改为 / 并在同一路径重新验收。当前没有发布公网地址。

## 许可

项目代码使用 [MIT](LICENSE)。本地图片单独适用 data/rights.json 的逐项许可，保留原始作者、链接与许可，部分为 Wikimedia Commons 等比例缩略图。Bump Foot 发行材料含 CC BY-NC-SA 4.0 限制，仅限非商业用途。远程封面热链自 Cover Art Archive、元数据来自 MusicBrainz（CC0），不下载、不转存、不重新分发；有 CAA 封面记录不代表获准使用。公开构建输出 NOTICES.txt，含本地封面和前端依赖署名。请勿把音乐资料或图片视作 MIT 素材。音乐平台商标及内容归相应权利人。
