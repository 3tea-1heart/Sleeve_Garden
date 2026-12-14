# M0 可行性记录 · 2026-12-15

## 环境与边界

初始 Sleeve_Garden 目录为空，无 Git 根目录。新建 main，没有 remote。Windows 上 Git 2.48.1、Node 24.14.1、npm 11.11.0、uv 0.10.9、Chrome 158.0.8127.108，另有 Edge。开始时 E 盘约 67 GiB、C 盘约 259 GiB 可用。py 启动器未识别解释器，嵌入版 Python 3.13 缺 venv，改用 uv 的 CPython 3.12.13。Git 在受限环境报 Schannel SEC_E_NO_CREDENTIALS，在本机只读 ls-remote 取得 topsters-classic 的 HEAD 603c950。gh auth status 返回 1，未验证写入权限。未创建远端或部署。

## 真实探针

- 用有名称、版本和联系网址的客户端按顺序查询 [Dummy 版本](https://musicbrainz.org/release/76df3287-6cda-33eb-8e9a-044b5e15ffdd) 的 /ws/2/release/{id}?fmt=json&inc=artists+release-groups。首次 503 busy，间隔后 200，Portishead，1994-08-22，XE。再查 [发行组](https://musicbrainz.org/release-group/48140466-cff6-3222-bd55-63c27e43190d) 的 inc=releases，200。本次响应内有 20 项，含上述版本及 1994-10-17 的 f3f1fbda-df20-4ee3-af8b-b64ebf9605cf。嵌套结果有上限，未用该数作全球版本总数。
- [CAA 清单](https://coverartarchive.org/release/76df3287-6cda-33eb-8e9a-044b5e15ffdd) 经 307、302 到 200，front ID 829521842。实际 Chrome 无头页通过 Image 请求该地址加 /front-250，经 307、302、200，解码 247×250。换成 00000000-0000-4000-8000-000000000000 返回 404 并触发 error。此处仅测加载，不保存图片，不推断跨域像素读取许可。清单可能给出 HTTP 地址，应从 HTTPS CAA 服务发起请求，不固定 Archive 最终节点。
- Playwright 在 http://127.0.0.1:9871 的临时上下文写入 IndexedDB，等待事务完成，刷新后读回 saved。持久化依赖同一浏览器、协议、主机、端口。隐私窗口和清站点数据会丢失。生产版另由 e2e 做业务验证。
- 最小 Vite 8.4.3 build 指定 /Sleeve_Garden/，入口脚本实际生成 /Sleeve_Garden/assets/index-BgB5G9e_.js。遵循 [Vite Pages 说明](https://vite.dev/guide/static-deploy.html#github-pages)，CI 在子路径重测完整应用。未验证远程站点或域名。
- 不做压测逼出 429。按 [限流规则](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting) 限制到每次至少 1.1 秒、单进程串行，遇到 429、503、超时退避。缓存与预算用本地测试复测。网络、服务端可用性和代理会变化。

## 数据和权限决定

[MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API) 非商业查询目前不需 key，须有可联系的 User-Agent。只取 [核心字段](https://musicbrainz.org/doc/MusicBrainz_Database)，如名称、MBID、发行日期和国家。[数据许可](https://musicbrainz.org/doc/About/Data_License) 将 CC0 核心与 CC BY-NC-SA 3.0 补充数据分开。不导入社区评分、用户标签和注解。

[CAA 接口](https://musicbrainz.org/doc/Cover_Art_Archive/API) 可查按版本归档的图片，也可查组代表封面。组封面不能默认归属每个版本。[归档政策](https://musicbrainz.org/doc/Cover_Art_Archive#Policy) 不授予通用复制权。可达、公开展示、图像处理、再分发、机器学习分开判定。默认未知即关闭。先通过文件说明页逐项核验来源、作者和授权再打包，保留原许可。参见 [Commons 复用说明](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) 和 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。页面声明可能被修订，需保留复查和下架能力。
