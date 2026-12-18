# Sleeve Garden 0.2 · 本机客户端

两种客户端均使用 app 的相对路径生产构建，包含 3,777 条记录和 110 张随包封面。另 3,667 个 CAA 引用在浏览时联网。离线可切换「本地封面」。图片授权见站点页脚 NOTICES.txt 和 [逐项署名](CREDITS.md)，本版限非商业试用。

## 使用

- Windows 解压或直接打开 Sleeve-Garden.exe。程序只在 127.0.0.1:5173 提供内置站点，优先用 Edge 应用窗口，缺少 Edge 时使用默认浏览器。关闭窗口后可用托盘图标重新打开或退出服务。若已有同地址画廊，程序会打开已有实例。要测试新版，请先退出旧实例。EXE 未使用商业代码签名证书。
- Android 8.0 以上使用 Sleeve-Garden.apk，需要较新的系统 WebView。安装文件以本项目本地生成的证书签名。安装时由用户自行确认来源。应用只声明联网权限，使用系统文档选择器导入文件、保存 JSON，外部音乐链接交给浏览器。尚未完成 Android 实机验收。
- 收藏和展厅属于当前浏览器配置或应用。不同浏览器、电脑和手机间请用「导入与备份」迁移，卸载前先备份。不要把备份传到代码仓库。
- 在「展厅」中点「新建展厅」，输入标题和前言，选背景和列数。在下方搜索并点击封面，或切换「只看收藏」。拖动把手或点箭头排列封面，逐张写注释，保存后可从下拉列表切换。手机编辑时采用双列，观展时恢复设定。删除展厅保留收藏和图片，移除本机导入图会同步将它从各展厅移出。

## 在 Windows 构建

先按 README 安装 Python 和 npm 依赖。还需要 .NET Framework 4.x 的 csc、JDK 17、Android SDK Platform 35 和 Build Tools 35.0.1。下面的三个环境变量替换为本机位置。Android 工具通过官方 SDK Manager 安装。构建不会自动下载工具。

```powershell
$py = '.\.venv\Scripts\python.exe'
$env:JAVA_HOME = 'C:\jdk-17'
$env:SG_BUILD_TOOLS = 'C:\Android\Sdk\build-tools\35.0.1'
$env:SG_ANDROID_JAR = 'C:\Android\Sdk\platforms\android-35\android.jar'
$env:PAGES_BASE = './'
& $py -m pipeline build
& $py -m pipeline validate
npm --prefix app run build
& $py -m pipeline.native
& $py -m pipeline.package
```

成品在 workspace/releases。构建先从静态产物按清单收集资源，再执行 Windows 回环自检、Android zipalign、apksigner verify 和 APK 内每个资源的字节比对。签名文件与凭据放在不受 Git 跟踪的 workspace/signing。请将此目录安全离线备份，避免他人读取。保留签名证书并增加 Android versionCode 才能提供后续覆盖安装。请勿把密钥、签名密码、本机缓存或用户数据加入仓库。
