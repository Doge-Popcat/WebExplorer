# Folio Desk 开发日志

> 文档先行。下面按时间追加，不删除历史失败记录。

## 2026-12-30 开发前基线

### 已完成
- 阅读任务需求，确认环境：Windows、Node.js 24、npm 11、Rust/cargo 1.98 已安装（WASM target 尚未安装，正在解决工具链写入/下载问题）、Edge 159、PotPlayer 位于 `D:\PotPlayer\PotPlayerMini64.exe` 且注册 `potplayer://` 协议。
- 编写 `01-requirements.md`（包含用户提及的全部功能及补充的非功能需求、路线图）、`02-architecture.md`、`03-testing-and-pitfalls.md`。

### 关键技术判断
- 浏览器扩展页面拖放目录 → `FileSystemDirectoryHandle`，自建资源管理器 UI；无法改造 Chrome/Edge 自带的 `file://` 索引页，也不需要。
- 不启用单独端口服务；使用 MV3 `onStartup` + `tabs.create` 自动打开扩展页，数据/操作直接在扩展页完成。
- 外部程序（PotPlayer、LibreOffice、ffmpeg 命令行）受“无法获得绝对路径 + 无原生桥”限制，列为后续可选原生伴随程序；当前视频用浏览器原生播放，Office 用纯浏览器库的基本编辑。
- Markdown 用 Rust→WASM；UI 与 Office 用 TypeScript/动态 import，Office 库为浏览器纯 JS，不影响“不依赖 Microsoft Office”。

### 当前风险/待办
- Rust `wasm32-unknown-unknown` 目标安装失败（rustup 下载/写入错误）；计划改用工作区内隔离的 `RUSTUP_HOME`/`CARGO_HOME` 并重试，不修改用户已有 Rust 环境。
- 必须在实现后给出真实（而非声称的）Office 保真度与测试结果。

### 代码结构
- 尚未编写代码；目录结构见 `02-architecture.md`。
