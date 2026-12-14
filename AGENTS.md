# Sleeve Garden

每轮先读本文件、docs/ARCHITECTURE.md、docs/PROJECT_STATUS.md、ROADMAP.md 和相关测试。确认 git status 与当前里程碑，选择可验收的小步，测试、记录、分批提交。

- 公共元数据从 data/seeds.json 进入 pipeline。新增图片须核实来源、作者和每项权限，写入 data/rights.json。不可将 CAA 返回或可访问视为许可。
- workspace、work、备份和个人图片都留在本机。仅 workspace/public 是 Vite 公共静态输入。CI 不联网采集。不要改变端口导致用户看不见收藏。
- app/src/model.ts 是公共契约源。改后运行 npm run schema，复核 schemas/catalog.schema.json，并同时测试 Python 和 TypeScript。
- 不覆盖无关工程，不向远端推送私人文件。用 README 中命令执行完整本地验证，报告实际通过和未测的边界。
