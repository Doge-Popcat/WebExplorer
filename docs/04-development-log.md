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

## 2026-12-30 实施完成、自动测试与桌面实测

### 环境/网络排障
- 默认 npm 缓存被拒 → 工程 `.npm-cache` + `npm_config_cache`。
- 官方 npm 元数据慢 → `registry.npmmirror.com` 安装 355 包（37s），同版本未换库；后用户给完全权限后官方 npm/GitHub 重试成功（见 `05-network-and-toolchain.md`）。
- Rust：原全局工具链 target 安装失败；在工程 `.toolchain/` 用 USTC 官方镜像装 Rust 1.101.0 + wasm32 目标；从 GitHub 官方发布下载 `wasm-bindgen 0.2.131`；MSVC 链接 Temp 权限失败改用工程 `.tmp`。原 `D:\RustEnv` 未改。
- GitHub SSH 验证成功，先提交并推送 `8503509` 到 `Doge-Popcat/WebExplorer` 的 `main`。

### 功能落地摘要
- **文件工作区**：拖放/系统选择器取 `FileSystemDirectoryHandle`；递归懒加载目录树；IndexedDB 保存最近句柄；OPFS 内置 14 文件示例；右键新建/重命名/副本/剪贴板复制/剪切粘贴/路径/下载/删除；原生 `move()` 优先+递归复制回退；删除二次确认；标签脏提示/关闭提示/beforeunload；切换工作区保护。
- **查看/编辑**：CodeMirror 6 多语言动态 import；Rust/WASM Markdown 引擎；HTML 静态安全预览 + 可配置 sandbox 脚本；图片查看器；原生视频/音频；Office 基础编辑与保存。
- **设置/启动**：草稿式设置对话框 17 个字段；`onStartup/onInstalled` 自动打开 + 恢复上次工作区；`action` 图标聚焦；仅 `storage` 权限；无端口服务。
- **文档/构建**：docs 01–06、THIRD-PARTY、README；`scripts/build-wasm.mjs`（自动识别工程内工具链、cargo test + wasm-bindgen）、`scripts/run-tool.mjs`（TMP 重定向）、`scripts/package.mjs`。

### 开发中发现并修复的问题
1. `ammonia` 默认清除 `<code class="language-*">`，导致 Markdown 代码块高亮失效 → 明确允许 `code` 的 class（仍是 inert CSS hook），加 Rust 单测；重建后 E2E 检查 `.hljs` 与关键词高亮通过。
2. DOCX 切换到编辑模式时 `converting` 状态进入 effect 依赖导致 cleanup 取消转换、无限等待 → 用 ref 防重入并移出依赖，转换成功并往返保存。
3. HTML 由禁用脚本切到允许脚本时，复用同一 iframe + ready 消息竞态 → 静态/动态 iframe 加不同 key，并加 `onLoad` 兜底；静态预览用 DOMParser 剥离 script，避免 Playwright/DevTools 的无害 blocked-script 噪声。
4. XLSX 测试误读单元格行列（F2 空白是正确，原表格合计在 E 列）；E2E 改为校验 B2 保存与 E2 公式；ExcelJS 本身往返正常（OPFS 与真实磁盘均验证）。
5. Playwright 测试检查器问题：helper 的 Page 类型、设置取消 storage 未知类型、多标签 strict mode 选择器、文本编辑/阅读默认模式选择；均修测试而非改产品行为。

### 测试记录
- Rust：`npm run build:wasm` → 7 passed（release WASM ~1,095,985 bytes）。
- Vitest：`npm test` → 31 passed / 4 files。
- E2E：`npm run test:e2e` → 5 passed（33.6s），覆盖见 `06-test-report.md`。
- 桌面 CUA（可见 Edge 159、独立 profile）：真实文件夹选择 + Edge 权限气泡；目录树/相对链接；右键菜单/重命名；真实 txt 编辑 Ctrl+S 后 PowerShell 验证磁盘内容；新建并永久删除后验证磁盘不存在；图片/视频播放；真实 XLSX 打开；15 张以上截图（`docs/screenshots/desktop/`）。
- 拖放：CUA 无系统级跨窗口输入权限；改用 headed Edge + CDP `Input.dispatchDragEvent` 发送真实文件夹路径，CUA 点击 Edge“保存更改”权限气泡 → 工作区成功加载。已在测试报告如实标注。
- 懒加载/内存抽样：欢迎 3.3MB JSHeap → 树 4.2 → Markdown 4.9 → XLSX 8.2；关闭 xlsx 后 DOM 无 `.xlsx-grid`，强制 GC ~6.9MB；仅打开对应文件后才出现 MarkdownViewer/WASM 或 ExcelJS chunk。细节见测试报告 §3。

### 当前代码结构（维护用）

```
folio-desk/
  README.md  docs/{01..06}-*.md  docs/THIRD-PARTY.md  docs/screenshots/desktop/
  app.html  sandbox-html.html  public/{manifest.json,icons,demo,vendor}
  src/background.ts  src/shared/settings.ts  src/generated/md-engine/
  src/app/{App.tsx,main.tsx,app.css,types.ts}
  src/app/lib/{path,fileKinds,languages,markdown,highlight,xlsxCells}.ts
  src/app/workspace/{fs,recent,demo}.ts
  src/app/components/{Explorer,Modal,Dialogs,ContextMenu,Toasts,FileKindIcon,WorkspaceStart}.tsx
  src/app/settings/SettingsDialog.tsx
  src/app/office/{docxOps,xlsxOps,pptxOps}.ts
  src/app/viewers/{ViewerHost,TextViewer,MarkdownViewer,HtmlViewer,ImageViewer,MediaViewer,DocxViewer,XlsxViewer,PptxViewer,UnsupportedViewer}.tsx
  scripts/{build-wasm,run-tool,package,make-icons,make_demo}.*
  tests/unit/*.test.ts  tests/e2e/{helpers,folio.spec}.ts
  wasm/md-engine/{Cargo.toml,src/lib.rs}  package.json package-lock.json playwright.config.ts vite.config.ts
  release/folio-desk-0.1.0.zip (+ .sha256)
```

### 未完成/后续
- 本版本不实现 PotPlayer/ffmpeg 原生联动（浏览器无法取绝对路径、无原生桥）；P3 终端仅路线图。
- Office 高保真/复杂格式限制、HTML 相对资源不完整、权限重启重新确认等已写入 README 和测试报告。
- 下一阶段可选：可选 Native Messaging 伴随程序（PotPlayer/ffmpeg）、更完整的 Office 预览/编辑、树虚拟滚动与搜索、真实文件夹重启后的权限体验。
