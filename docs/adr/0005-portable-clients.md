# 0005 · 静态站点与本机壳

2026-12-17，接受。

同一 React 代码承担三个客户端的目录、私人展厅、对决和备份逻辑。GitHub Pages 使用项目子路径，客户端使用相对路径。Windows 使用系统 .NET Framework 编译单文件，嵌入站点压缩包并且仅从内存提供清单内的文件，保留既有本机端口。浏览器提供渲染与 IndexedDB，省去打包 Chromium 的体积。代价是需要较新的浏览器和可用的固定端口。

Android 采用系统 WebView 和固定本地 HTTPS 来源，拦截资源并按白名单读取包内文件。禁用明文流量、文件协议和内容协议访问，外链交由系统处理。文档导出桥只接受 JSON 字符串，目标由用户在系统选择器确认。参考 [加载应用内内容](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content) 和 [apksigner](https://developer.android.com/tools/apksigner)。系统 WebView 版本差异、文件选择器和返回手势仍需真机验证。

展厅以 UUID 为键，顺序与注释按发行记录的稳定 ID 保存。IndexedDB 由 3 升至 4，仅增加 exhibitions 表。备份保持原有格式号并增加可选字段，新版本可导入旧版数据。旧版严格校验器无法导入包含展厅的新备份。
