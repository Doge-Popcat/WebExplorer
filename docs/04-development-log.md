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

## 2026-12-30 v0.2.0（用户二次需求）

### 需求
- 打开文件夹时显示独占全屏 Explorer，并增加 Explorer 功能；标签中键关闭；PDF 阅读（每行 1/2/3 页）；Notebook 阅读并在打开时启动 IPython 内核；允许浏览器扩展外增加尽量少、清晰的本机交互文件；Office 可参考开源实现迁移；注意版本管理（用户已安装 0.1.0）。

### 实施
- 版本升至 **0.2.0**（package、lock、manifest、Companion）；顶栏/状态栏显示 `v0.2.0`；manifest 固定 key 保持扩展 ID 不变；`onInstalled(update)` 尝试刷新旧 app 标签。发布物改为 `release/folio-desk-0.2.0.zip`（含扩展 + companion + README），旧 0.1.0 包删除。
- **全屏 Explorer**：新增 `src/app/components/ExplorerView.tsx`；App 状态 `explorerMode/fsRevision`；进入工作区/无活动标签默认全屏；导航历史/面包屑/搜索/排序/详细信息与大图标/多选/键盘 F2/Delete/Ctrl+A/Enter/Esc/多选批量删除/工具栏/右键。手册/测试见 README、release notes。
- **中键关闭**：tab 容器 onMouseDown(button=1) → requestCloseTab；脏标签仍弹三选一；测试修改为中键关闭干净标签与脏标签触发提示。
- **PDF**：新增 `PdfViewer.tsx` + `pdfjs-dist 6.5.438`；本地 worker/fonts/cmaps/wasm；1/2/3 列真正 grid 切换，缩放/旋转/跳页；IntersectionObserver 仅保留近视口 canvas（非近视口条件卸载 canvas，避免大量默认画布），E2E 验证 1 列 6 页只渲染 1 页。demo 新增 6 页 `docs/示例报告.pdf`（由 make_demo.py 生成），DEMO_VERSION 1→2 仅补新文件保留旧编辑。
- **Notebook + Companion**：新增 `NotebookViewer.tsx`、`companion.ts`、`companion/`（Rust std+serde HTTP、`kernel_worker.py`、config、README、exe）、demo `notebooks/演示.ipynb`、设置页 Notebook 内核（端口 17321、自动启动）、demo 版本迁移。Notebook 离线可读已有输出；打开时自动尝试启动内核；支持运行/全部运行/关闭内核；HTML 输出 sandbox 不执行脚本；输出不回写 .ipynb。
- **Office**：DOCX 基础编辑补 `<u>/<ins>` 下划线写回；XLSX 增加 ↑/↓ 导航。调研 Rust Office crates（`docx`,`rust-docx`,`pptx-rs2`,`xlsx-intact` 等）与 Rust Explorer 项目（Arke/rustyfiles/glint，仅交互参考）；不复制代码。未做完整高保真迁移，限制照旧并在 release notes 说明。
- **文档**：新增 `docs/07-v0.2.0-release-notes.md`、`companion/README.md`；更新 README、01/02/04/05/06 docs。

### 调试/修复记录
- Companion 首次浏览器 fetch 返回 `origin is not allowed`：Chrome 扩展 host-permission fetch 不带 Origin；服务器改为允许缺失 Origin、仍拒绝不匹配网页 Origin，并日志记录拒绝的 Origin。修复后 Playwright Notebook 通过。
- Playwright 测试 `new URL(chrome-extension URL).origin` 在 Node 返回 `'null'`（但浏览器 fetch 的 Origin 可能是空/真实），测试改为固定 `chrome-extension://<id>`。
- Notebook 离线自动连接会有一条浏览器 `ERR_CONNECTION_REFUSED` 网络日志（预期）；测试只忽略该已知日志。
- jupyter_client 连接信息 JSON 初版残留在 `companion/` 目录；`kernel_worker.py` 的 finally 增加 `cleanup_connection_file()`/`cleanup_ipc_files()`，重跑 Notebook E2E 后确认无 `tmp*.json` 残留。
- PDF 懒渲染初版未卸载非近视口 canvas；改为条件渲染 canvas（近视口才存在）后 E2E 通过；另 CSS/JS 修改一次重构建。
- 旧测试假设 host_permissions 为空 → 更新为仅 `http://127.0.0.1/*`（Companion）。helpers 适配全屏 Explorer 默认（`enterDemo` 默认先双击 README 打开编辑器布局，测试全屏用 `toEditor=false` + `openViaExplorer`）。
- TypeScript `React.ReactNode` 未导入、`MouseEvent` 类型冲突、settings 测试补齐端口校验等均在开发中修复。

### 验证
- Vitest 34 passed；Rust 7 passed；E2E 8 passed（最终复跑 53.1s）之后再做最终 verify 与 package。
- Companion 直接 API 通过（kernel/start 3.3s，execute 输出/错误 traceback，stop，evil Origin 403）。

### 当前代码结构增补
```
src/app/components/ExplorerView.tsx
src/app/viewers/{PdfViewer,NotebookViewer}.tsx
src/app/lib/companion.ts
companion/{src/main.rs,kernel_worker.py,config.json,Cargo.toml,Cargo.lock,folio-companion.exe,README.md}
public/pdf/{standard_fonts,cmaps,wasm}    (pdf.js 本地资源)
public/demo/files/docs/示例报告.pdf  public/demo/files/notebooks/演示.ipynb
tests/e2e/{notebook.spec.ts,v2-features.spec.ts}
docs/07-v0.2.0-release-notes.md
release/folio-desk-0.2.0.zip (+ .sha256)
```

### 版本安装提醒
- 用户已安装 0.1.0：需在 `edge://extensions` 点 Folio Desk 卡片的重新加载；关闭/重开工作台标签；确认顶栏/状态栏 `v0.2.0`；不要继续用旧 0.1.0 标签/旧 zip。详见 release notes §1。

## 2026-12-30 v0.2.1（用户中文 Notebook 连接错误 hotfix）

### 用户现象
- 用户已运行 `companion/folio-companion.exe`，Notebook 仍显示未连接，内核请求失败 `读取 worker 输出失败：stream did not contain valid UTF-8`。

### 根因/复现
- 检查到用户从资源管理器运行的 0.2.0 exe 进程（端口 17321，`kernelRunning:false`）。在 17322 用旧 exe 复现：中文输入 → `invalid JSON request`；ASCII 源打印中文 → 500 `stream did not contain valid UTF-8`。本机 Python 重定向 stdout 的默认编码为 GBK，旧 worker 以 `ensure_ascii=False` 向 stdout 写中文；旧 Rust 用 UTF-8 `read_line` 读取，报错。另 ipykernel 默认继承 worker stdout，潜在污染 JSON 行。

### 修复
- `kernel_worker.py`：stdin/stdout/stderr 强制 `reconfigure(encoding="utf-8", errors="replace")`；JSON 用 `ensure_ascii=True`；`KernelManager.start_kernel(stdout=subprocess.DEVNULL)`。
- `companion/src/main.rs`：worker 启动加 `-X utf8` 与 `PYTHONUTF8=1`/`PYTHONIOENCODING=utf-8`；`read_message` 改为按字节 `read_until` + `from_utf8_lossy`，跳过非 JSON 噪声行（最多 32 行）。
- 版本 0.2.1（package、lock、manifest、Cargo）；exe 376,320 字节；更新脚本/Notebook demo 最后单元加入中文+emoji 输出测试；测试支持 `FOLIO_TEST_COMPANION_PORT`/`FOLIO_TEST_COMPANION_EXE`（不干扰用户 17321 实例）。
- 用户旧的 0.2.0 Companion 进程（端口 17321，kernel 未运行）已停止并替换为 canonical 0.2.1 exe；新的 0.2.1 已启动，health 返回 0.2.1。未终止其他用户的 Python 或 Edge 窗口。

### 验证
- 新 exe/worker 在 17322 直接 API：中文+emoji+变量+`os.write(1, ...)` 原始 stdout 噪声全部通过；stop 正常。
- `FOLIO_TEST_COMPANION_PORT=17322` + 新 exe：完整 E2E **8 passed**（51.4s）；Notebook 新增中文输入输出、Companion 0.2.1 和原始 stdout 噪声断言；Vitest 34 passed。默认 17321 Companion 测试后仍运行/空闲。

### 文档/交付
- 新增 `docs/08-v0.2.1-hotfix.md`；更新 README、06、07、04、01、companion/README；发布包改为 `release/folio-desk-0.2.1.zip`（旧 0.2.0 zip 删除）。

## 2026-12-30 v0.2.2（Notebook 运行抖动与耗时显示）

### 用户反馈
- 在 ipynb 中运行代码时窗口因上方提示出现/消失而抖动；建议默认增加每条代码运行时间（类似 VS Code）。

### 实施
- `NotebookViewer`：顶部 banner 仅持久 `offline` 状态渲染；starting/busy/stopping 只更新固定宽度 kernel pill/tooltip；busy 时保留（禁用）“全部运行”“关闭内核”按钮保持工具栏布局；`.kernel-pill` 定宽居中（250px，窄屏 220px）。
- `executeCell()` 用 `performance.now()` 计时并在 gutter `.notebook-prompt-row` 中显示 `.notebook-duration`；单条/全部运行共用；格式 ms / s / m s；不持久化、重开或重新解析后清空；耗时含内核通信墙钟时间。
- CSS：gutter 75→86px（窄屏 62→76px）、新增 prompt-row/duration 样式。
- demo notebook 最后一个单元加入 `time.sleep(0.35)`（并保留中文/emoji 输出）用于可见计时和稳定捕获 busy 状态。
- 扩展版本 0.2.2（package/lock/manifest）；Companion 保持 0.2.1 无须重启/替换。发布包改为 `release/folio-desk-0.2.2.zip`，删除 0.2.1 zip。

### 验证
- Notebook E2E 新增：busy 时无 banner；运行前/中/后 `.notebook-scroll` 顶部、最后 cell 顶部、toolbar 高度差 ≤0.5px；完成后 duration 文本匹配；重开后 duration 数量 0。完整 E2E 8 passed（约 52.7s，使用 17322 测试 Companion，用户 17321 Companion/内核未触碰）；Vitest 34 passed。

### 文档
- 新增 `docs/09-v0.2.2-notebook-timing.md`；更新 README、06、01、04 与 companion README 索引；`docs/08` 标为历史版本。

## 2026-12-30 v0.2.3（Markdown LaTeX 公式）

### 用户反馈
- Markdown 中 LaTeX 公式没有正确渲染。

### 实施
- Rust md-engine：启用 `pulldown-cmark` `Options::ENABLE_MATH`；ammonia 允许 `span` 的 `class`（保留 `math math-inline/display` 占位符）；新增第 8 个 Rust 单测验证数学占位与代码隔离；重新生成 `src/generated/md-engine/`。
- `src/app/lib/tex.ts`：纯 TS 扫描器把 `\(...\)` → `$...$`、`\[...\]` → `$$...$$`，跳过 fenced/行内代码、转义反斜杠、未闭合与空公式；`markdown.ts` 在 WASM 调用前应用；新增 5 个 Vitest 单测。
- 新增 `katex@0.19.5`（官方 npm，MIT）。新增 `src/app/lib/math.ts`：存在 `.math` 占位符时才动态 import KaTeX JS + CSS（字体/CSS 本地打包）；`renderToString({displayMode, trust:false, throwOnError:false, strict:'ignore', output:'htmlAndMathml'})` 原地替换，加 `math-rendered`；失败保留源码。
- 集成：`MarkdownViewer` 在 highlight 后调用 `renderMathElements`；`NotebookViewer.MarkdownCell` 用 ref + `[html]` effect 调用同一函数；新增 CSS（display block、横向滚动、行内字号、notebook 调整）。
- 示例：`markdown-lab.md` 增加行内/块级/反斜杠定界符公式和代码内 `$x$`/`\(x\)`；demo Notebook 第一 Markdown 单元增加 `$E=mc^2$` 与积分 display 公式。
- 扩展版本 0.2.3（package/lock/manifest）；Companion 不变（0.2.1）。发布包改为 `release/folio-desk-0.2.3.zip`（旧 0.2.2 删除）。

### 验证
- `npm run build:wasm`：Rust 8 passed；WASM 重新生成。
- Vitest：39 passed / 5 files。
- E2E：8 passed（约 55.3s，使用 17322 测试 Companion 避免影响默认 17321）。Markdown 断言 3 inline + 2 display KaTeX 渲染、0 katex-error、`.katex-display` computed display block、code 内 `$x$`/`\(x\)` 不渲染；Notebook math 断言 1 inline + 1 display 通过；计时/抖动/Unicode/PDF/Explorer/Office 回归全部通过。
- 构建产物新增 lazy `katex-*.js`（约 262 KB）、`katex-*.css`（约 30 KB）与约 1.07 MB 字体；无公式时 math.ts 提前返回不加载。

### 文档
- 新增 `docs/10-v0.2.3-math.md`；更新 README、06、01、04、THIRD-PARTY、09、companion README 索引。

## 2026-12-30 v0.2.4（带空格的美元公式修复）

### 用户反馈
- 提供截图：`($\alpha $为实数)` 的公式未渲染，仍显示原始 `$\alpha $`；其余公式正常。属于 v0.2.3 的遗漏场景。

### 根因
- pulldown-cmark 0.13.6 的 `$` math can_open 要求起始后一个字节不是 ASCII 空白，can_close 要求结束前一个字节不是 ASCII 空白；`$\alpha $` 因尾部空格不被识别；v0.2.3 只补了反斜杠定界符转换，未处理美元内侧空白。

### 实施
- 重构 `src/app/lib/tex.ts`：`transformOutsideCode` 统一跳过 fenced/inline code；plain 段先 `convertBackslashDelimiters` 再 `trimDollarMathPadding`。
- `trimDollarMathPadding` 只配对单 `$...$`，保留 `$$...$$` 原样；跳过转义 `$`/未配对；内侧有首尾空白且 `isMathCandidate(trimmed)`（含 `\ ^ _ { } = < > + - * / |` 或单个拉丁/希腊字母）时 trim 边缘空白；不转换 padding 前后不像数学的文本/货币（`$ 5 and $ 10`、`$ USD $` 保持）。
- `tests/unit/tex.test.ts` +3 用例（共 8）：截图相同 `($\alpha $为实数)`、反斜杠带空格、单变量、货币、代码隔离、display 保持。
- `public/demo/files/docs/markdown-lab.md` 新增 `($\alpha $ 为实数)` 示例；E2E inline 渲染数 3→4。
- 扩展版本 0.2.4（package/lock/manifest）；Companion 保持 0.2.1；旧 0.2.3 zip 删除，发布包改为 `release/folio-desk-0.2.4.zip`。

### 验证
- Vitest **42 passed / 5 files**；Rust 8 passed；E2E **8 passed**（约 54.1s，使用 17322 测试 Companion，默认 17321 保持运行）。E2E `folio.spec.ts` 的 inline 4 / display 2 / 无 katex-error / code 内原样 / CSS computed block 全部通过；Notebook/耗时/抖动/Unicode/PDF/Explorer/Office 回归通过。

### 文档
- 新增 `docs/11-v0.2.4-math-padding.md`；更新 README、06、01、04、10、02、companion README 索引。

## 2026-12-30 v0.2.5（KaTeX 部分错误公式自动修复）

### 用户反馈
- 新截图：参数方程中的 `\begin{align}` 在 inline `$...$` 里被显示红色原文；另一“完全事件组”公式也是红色原文。属于 KaTeX 识别后的解析错误，不是未识别定界符。

### 根因
- KaTeX 默认 `throwOnError:false` 会把整个未闭合分组/失败段显示红色；KaTeX 0.19.5 不总输出 `.katex-error` 类，旧 E2E 仅检查该类不足。
- inline `\begin{align}` 触发 `{align} can be used only in display mode.`；公式末尾少 `}` 触发 `Expected '}', got 'EOF'`。

### 实施
- 新增 `src/app/lib/mathRepair.ts`：`mathRenderAttempts` 先原公式；失败后尝试 inline 环境映射（align→aligned、gather→gathered、alignat→alignedat、split/flalign/eqnarray→aligned、multline→gathered；equation/displaymath unwrap）、末尾补缺失 `}`（忽略转义括号）、组合；inline 仍失败时尝试 displayMode=true。
- `math.ts`：改用 `throwOnError:true` 逐候选；成功给占位符 `math-repaired`/`math-display-fallback`；全部失败才用红色原文回退 + `math-error` + console.warn。`trust:false`、`strict:'ignore'`、`output:'htmlAndMathml'` 不变。
- CSS 增加 `.math-inline.math-display-fallback` 块级居中/横向滚动样式。
- `markdown-lab.md` 新增 inline `\begin{align}` 参数方程（E2E inline 4→5）；`tests/unit/mathRepair.test.ts` 新增 6 tests（真实 KaTeX 渲染验证），合计 48 tests。
- 扩展版本 0.2.5（package/lock/manifest）；Companion 保持 0.2.1；旧 0.2.4 zip 删除，发布包改为 `release/folio-desk-0.2.5.zip`。

### 验证
- Vitest **48 passed / 6 files**；Rust 8 passed；Playwright full E2E 8 passed（约 54.0s，17322 测试 Companion）；新增红色样式 span、math-error、math-repaired 断言后 Markdown 用例复跑通过。
- E2E：inline 5（含 inline align 自动修复）、display 2、math-repaired=1、math-error=0、无 #cc0000 span、无 .katex-error、KaTeX CSS computed block；代码内 $x$ / \(x\) 不渲染；Notebook/计时/抖动/Unicode/PDF/Explorer/Office 回归通过。

### 文档
- 新增 `docs/12-v0.2.5-math-repair.md`；更新 README、06、01、04、11、02、companion README 索引。

## 2026-12-30 v0.2.6（跨空行 `$$...$$` 块公式修复）

### 用户反馈
- 新截图：含空行的 `$$ ... $$` 公式（转置线性组合、协方差矩阵推导）整段显示黑色原文和 `$$`，没有渲染。旧的第一张 inline align 截图仍是 v0.2.5 对应修复；如更新后仍红需原始文本。

### 根因
- pulldown-cmark 的数学解析发生在段落内；`$$` 后/公式行间/结尾 `$$` 前的空行结束段落，配对被拆开。WASM 探针确认 `$$\n\ny^T=x^TA\n$$` 输出普通段落，而无空行版本输出 math-display。v0.2.3–0.2.5 的 tex 预处理未处理 display 内部空白。
- 截图 3 中 `\begin{aligned}` 内还嵌 `\begin{equation}`；识别为 math 后由 v0.2.5 环境解包处理。

### 实施
- `src/app/lib/tex.ts` 新增 `normalizeDisplayMathBlocks`：在非代码 plain 段配对未转义 `$$...$$`，将内部纯空白行序列折叠为单个换行；不改其他字符；空行无的 display 与 inline 公式不变。顺序为 `convertBackslashDelimiters` → `trimDollarMathPadding` → `normalizeDisplayMathBlocks`。
- demo `markdown-lab.md` 的 display 积分块增加空行作为回归；`tex.test.ts` +2（共 10）、`mathRepair.test.ts` +1（共 7）覆盖跨空行、code 隔离、嵌套 aligned/equation。
- 扩展版本 0.2.6（package/lock/manifest）；Companion 保持 0.2.1；旧 0.2.5 zip 删除，发布包改为 `release/folio-desk-0.2.6.zip`。

### 验证
- Vitest **51 passed / 6 files**；Rust 8 passed；Playwright full E2E **8 passed**（约 52.6s，17322 测试 Companion，默认 17321 保持运行）。
- Markdown E2E：inline 5（含 align 修复 `.math-repaired`=1）、display 2（其中一个 `$$` 内带空行）、无 `.math-error`/红色 span/`katex-error`，`.katex-display` computed block；Notebook/计时/抖动/Unicode/PDF/Explorer/Office 回归全过。

### 文档
- 新增 `docs/13-v0.2.6-display-math-blank-lines.md`；更新 README、06、01、04、12、02、companion README 索引。

## 2026-12-30 v0.2.7（裸 `\mathop \bigcup` 运算符修复）

### 用户反馈/原始公式
- 用户提供原文：`${{A}_{i}}\bigcap {{A}_{j}}=\varnothing, i\ne j ,\underset{i=1}{\overset{n}{\mathop \bigcup }}\,=\Omega $`。v0.2.6 仍显示红色原文。

### 根因
- v0.2.4 trim 后已被 pulldown 识别为 math；KaTeX 报 `Got function '\bigcup' with no arguments as argument to '\mathop'`，因为 `\mathop \bigcup` 参数没加 braces。v0.2.5 的候选只覆盖 environments/equation/缺括号，未覆盖此命令。

### 实施
- `mathRepair.ts` 的 `repairEnvironments` 增加 regex：`\mathop` + 可选空白 + 非 `{` 的单个 token（command 或字符）→ `\mathop{token}`；已加 braces 不变。只是 fallback 候选，不改原始有效公式。
- `mathRepair.test.ts` 新增用户原式 test（共 8）；demo `markdown-lab.md` 加入原式（含尾随空格）；E2E inline 6、math-repaired=2；其余断言保持。
- 扩展版本 0.2.7（package/lock/manifest）；Companion 0.2.1 未改；旧 0.2.6 zip 删除，发布包改 `release/folio-desk-0.2.7.zip`。

### 验证
- Vitest **52 passed / 6 files**；Rust 8 passed；Playwright full E2E **8 passed**（约 52.8s，17322 测试 Companion，默认 17321 保持运行）。Markdown E2E 重点：inline 6（align + mathop 公式各 repaired）、display 2、math-error=0、无 #cc0000、无 katex-error、代码内不渲染。

### 文档
- 新增 `docs/14-v0.2.7-mathop-operator.md`；更新 README、06、01、04、13、02、companion README 索引。

## 2026-12-31 v0.3.0（可选：浏览器网页拖放导入 OPFS 副本）

### 用户需求
- 拖拽文件进入普通浏览器窗口时，希望像打开新文件/文件资源管理器一样由 Folio Desk 接管，可在设置中调整以代替浏览器默认行为；同时要谨慎处理查看/修改冲突。另要求检查上次关机/后台任务被杀后是否有文件损坏。

### 关键调研/取舍
- Edge 159 实测：ordinary page 的 `DataTransferItem.getAsFileSystemHandle()` 在 isolated content script 的 drop 回调内**同步调用**可以拿到文件句柄；但 `chrome.runtime.sendMessage` 用 JSON 序列化，句柄变 `{}`；`window.postMessage` 跨来源发送 handle 会被静默丢弃（ready/hello 消息能到，带 handle 的消息不到）。只发 `File`/`ArrayBuffer` 跨来源能到。
- 因此全局拖放采用 **File 快照 → 扩展来源接收页 → OPFS 唯一 UUID 副本**，不尝试写回原文件；原文件/原句柄不进入写入链路，从根上避免浏览器默认导航、网页自身 drop、其他标签/工作区之间的写冲突。直接打开原文件夹仍用既有 `kind='local'` 工作区。
- 可行方案：content script 同步 `window.open(drop-receiver.html#token=uuid)`（保住用户激活，否则弹窗拦截/异步丢 drop 数据），接收页发 ready，content script 在 receiver ready 后递归读 `FileSystemEntry` 并 `postMessage` File 数组；测试证明有效。
- 补充：直接注入 MAIN world 或动态把 iframe 拖入时启用 hit-test 的方案在 CDP 的无头实测中不可靠，未采用；改用始终 opt-in 的隔离世界 content script + 新标签接收页。

### 实施
- 设置：`Settings.browserFileDrop` 默认 false，`normalizeSettings` 单测；SettingsDialog“安全与交互”新增开关/副本说明，仍只在保存时生效。
- 权限：manifest 增 `scripting`、`optional_host_permissions: ["http://*/*","https://*/*"]`、`web_accessible_resources: ["drop-receiver.html"]`；host_permissions 仍仅 loopback。新增 `src/shared/dropAccess.ts`：权限检测/请求/撤销、动态注册/注销、幂等串行、向已打开 http/https 标签注入；background 在启动/安装/权限移除时核对。
- 内容脚本：`public/drop-main.js`（默认不注入；开启后才动态注册；isolated world）；文件拖入捕获、Shadow DOM 提示、Shift/Alt 放行、真实事件校验、同步抓取 entries、先开 receiver、握手后收集并发送 File/目录结构；上限 500 文件 / 300 MB / 2000 文件夹 / 32 层；storage.onChanged 立即停用。
- 接收页：`drop-receiver.html` + Vite `drop-receiver` 入口 + `src/drop-receiver/main.ts`；校验 opener/token/http(s)，校验路径/重名/文件目录冲突/大小，写入 `folio-drop-imports/<uuid>`，失败递归清理；`chrome.storage.session` 交接并 `location.replace(app.html?dropImport=...)`。
- App：boot effect 优先消费 `dropImport`（跳过恢复旧工作区）；`WorkspaceState.kind` 增加 `'import'`；`adoptWorkspace` 对 import 不写 last workspace；单文件调用 openFile，文件夹/多文件进入 Explorer；侧栏/全屏 eyebrow/topbar pill/保存 toast 标明副本；新增 `src/shared/dropImport.ts` 路径/元数据/OPFS helpers。
- 版本：扩展 package/lock/manifest 0.3.0；Companion 0.2.1 未改；新增 `docs/15-v0.3.0-browser-drop-import.md` 与发布包 `release/folio-desk-0.3.0.zip`（生成后删旧 0.2.7 zip）。

### 验证
- Vitest：**56 passed / 7 files**（新增 dropImport 3 tests、settings 1 test）。
- Playwright full E2E：**9 passed（约 1.0 分钟）**，17322 测试 Companion；新增 `tests/e2e/browser-drop.spec.ts`（生产 manifest 用测试副本预授予 http/https 可选权限，以避开无头无法点击的原生权限气泡）：保存设置→注册+注入已打开页面→CDP 拖入文件→新标签副本→编辑保存原磁盘文件字节不变→拖入嵌套文件夹→关闭设置注销；其余 8 场景回归通过。Rust 8 passed 未改。
- 完整性复查（关机/后台任务被杀后）：`git fsck --full` 正常、git 无已跟踪改动、v0.2.7 zip 哈希与 `.sha256` 一致、原 52 单测通过、Companion 0.2.1 health ok/kernelRunning（新 PID 10428，未杀）。未发现文件损坏；短暂出现过的 `.main.rs.swp` 为未跟踪临时文件，随后消失，未进入版本库。

### 文档
- 新增 `docs/15-v0.3.0-browser-drop-import.md`；更新 README、docs/01、02、04、06。

## 2026-12-31 晚 v0.3.1（修复设置保存卡住 + Explorer 三区域拖放）

### 用户反馈/根因
- v0.3.0 开启网页拖放后点“保存设置”卡住：`saveSettingsFromDialog` 直接 await `chrome.permissions.request`；浏览器的原生可选权限确认若未注意/点击，Promise pending，`busy` 无限为 true，按钮停在“正在保存…”。无头测试当时用预授权副本绕过了这条真实路径。
- 用户建议保留并让全局拖放可调，并在插件自己的 Explorer 拖入文件/文件夹时区分“覆盖工作区 / 打开新标签页 / 文件资源管理器”。

### 实施
- 授权 UX：保存不再调用 `chrome.permissions.request`，只调用 `hasDropHostAccess()` 快速检查；未授权则立即抛错且设置不保存。SettingsDialog“安全与交互”增加权限状态行/“授权访问网站…”按钮（唯一触发原生权限提示的用户手势）；`requestDropHostAccess(30_000)` 用 `Promise.race` 超时避免永久等待；取消/关闭且原设置关闭时 revoke 误授权；标签加“（推荐）”。默认关闭不变。
- Explorer 三栏拖放：`DropZone` 坐标命中/悬停高亮；`dragenter` 也设置 hover。`覆盖工作区` 仅接受文件夹并沿用 handle→adopt local 流程（含未保存确认）；`打开新标签页` 从 handles 递归收集 → 共享 OPFS 写入 → `chrome.tabs.create` 新标签接管；`文件资源管理器` 复制到 Explorer 当前目录（`ExplorerView.onDirectoryChange` → `explorerDirRef`），同名自动 `name - 副本` 不覆盖，`resolve` 阻止目录自复制，失败清理新顶层项。其余布局维持旧单区覆盖层。
- 重构：`src/shared/dropImport.ts` 增加 `validateDropImportPayload`/`writeDropImportDirectory`；`src/app/workspace/dropHandles.ts` 新增 `collectDropFromHandles` 与 `copyDropHandlesIntoDirectory`；receiver 改用共享写入；App 新增 `importDropIntoNewTab`/`importDropIntoCurrentDirectory`。
- 版本 0.3.1（package/lock/manifest）；Companion 0.2.1 未改；旧 0.3.0 zip 打包后删除，新包 `release/folio-desk-0.3.1.zip`。

### 验证
- Vitest **56 passed / 7 files**；Rust 8 passed 未改。
- Playwright full E2E **11 passed（约 1.2 分钟，17322 测试 Companion）**。新增 `tests/e2e/app-drop-zones.spec.ts`：
  1. 全屏 Explorer 拖入文件出现三栏/文案/hover；覆盖区单文件被拒绝且不切工作区；import 区复制到根目录并能在查看器读回内容；同名第二次自动 `- 副本`；进入 docs 后 zone 文案 `/docs` 并复制进 docs；newTab 区单文件打开新标签副本且原标签仍在 docs；文件夹进入新标签页区保留 nested 结构。
  2. 生产 manifest 无预授权：开启开关出现“授权访问网站…”按钮；直接保存 2.6s 内出现“尚未授予…”错误，按钮恢复可操作，设置未写入、无注册脚本、权限未授予；取消后权限仍未授予。原 9 场景回归通过。
- 真实 Edge 原生权限提示无法无头点击；该按钮使用标准 permissions.request，30 秒超时与清晰提示已实现，需用户在真实浏览器点允许。

### 文档
- 新增 `docs/16-v0.3.1-drop-settings-and-zones.md`；更新 README、docs/01、02、03、04、06。

## 2026-12-31 夜 v0.4.0（静态网页权限 + 原文件夹新标签 + 阅读模式 + PPT/图片/Explorer）

### 用户反馈
- 保存设置仍卡住且浏览器无确认按钮；文件夹拖入浏览器仍旧默认方式。
- 打开文件夹希望默认可改、不复制；Explorer 只列名称；不要预读全部文件；大目录可打开；关闭浏览器/文件标签应询问未保存修改。
- PPT 页面太小无法调、图片不显示；图片查看建议放大缩小（Ctrl+滚轮）；CSV/JSON 等阅读模式；打开文件时拖入文件夹没有三栏选项。

### 根因/取舍
- v0.3.1 仍靠 `chrome.permissions.request` 的可选 host 权限；真实 Edge 中该原生提示不稳定出现，导致全局脚本从未注册；改为静态 `host_permissions`（含 loopback），彻底移除权限请求/授权按钮/超时/撤销逻辑；Edge 仅在安装/重载时显示网站权限警告。动态脚本仍由设置开关控制，默认关。
- Explorer 加载时对每个文件 `getFile()` 是卡大目录主因；改为只列名称/类型，不预取；移除两列和大小/修改日期排序。
- 全局网页拖放跨来源无法传 FileSystemHandle，副本不变；插件内拖入单个文件夹到新标签可直接用原 handle 打开 `local` 工作区（新 tab 需新 query boot 分支读取最近记录并检查已授权权限）。

### 实施
- 权限：manifest `permissions:[storage,scripting]`，`host_permissions:[127.0.0.1, http/*, https/*]`、删除 optional；简化 dropAccess/App.saveSettings/SettingsDialog/background。`syncDropScripts` 保留注册/注销+注入；未改 content script 协议。
- 拖放：三栏条件 `workspace` 即可（文件打开布局也显示）；newTab 单文件夹走原生读写授权 + saveWorkspaceRecord + `app.html?openWorkspace=`；App boot 新增 `openWorkspaceId` 分支（权限要求 granted、touch、adopt local）；文件/多项目仍 OPFS 副本。newTab 描述更新。
- Explorer：Row 只留 entry；effect 只 listDirectory；SortKey/名称类型两列；grid meta 类型；移除 formatModified/size 用法。
- data：fileKinds 加 `data`/DATA_EXTENSIONS（CSV/TSV/JSON/JSONC/JSON5/NDJSON/JSONL/YAML/YML/TOML/INI/CFG/CONF/PROPERTIES/ENV/XML/XSD/XSL/PLIST），defaultMode read、canToggle data；App textKinds/modeLabels；ViewerHost case data；DataViewer + dataPreview.parseDelimitedPreview（500行×80列）+ CSS；tests dataPreview/fileKinds；E2E data-reader。
- PPT：pptxOps 解析 slide rels/图片（PptxPicture, 常见 MIME，不支持占位，data URL），SlideCanvas 渲染图片；Viewer 加 25–400% zoom 状态/滑块/按钮/适应宽度、非 passive wheel；CSS 移除 900px max-width；演示 PPTX 通过 python-pptx 添加第 4 页图片示例；E2E 断言图片 naturalWidth/缩放。
- 图片：ImageViewer 原生非 passive wheel（Ctrl/Meta 才缩放），扩展 APNG/JFIF/JPE/PJP；E2E Ctrl+wheel 适应→112%。
- 测试：更新 E2E html 权限断言、Explorer 两列、浏览器拖放改生产 dist；新增 data-reader、unsaved-close、editor 布局三栏；`产品介绍.pptx` 4 页。版本 0.4.0。

### 验证
- Vitest **63 passed / 8 files**；Rust 8 passed 未改；Playwright full E2E **13 passed（约 1.6 分钟）**。
- 有头可见 Edge 真人式（真实鼠标/键盘/滚轮）：保存设置 73ms；普通网页拖入文件夹成功导入新标签；JSON/CSV/YAML 阅读；PPT 第 4 页图片 naturalWidth=1280、Ctrl+wheel 100→110%、按钮放大宽度增加；图片 Ctrl+wheel 适应→112%；打开文件时显示三栏。截图 `docs/screenshots/v040-*.png`（7 张）。
- CUA：在独立 Edge 原生“保存更改”提示上 UIA invoke；新标签打开 `verify-newtab-original-folder` 的 local 工作区；CUA 双击 `原始文件.txt`、输入 `CUA-REAL-WRITE-CHECK`、Ctrl+S；磁盘原文件确认写入两行。证明原文件夹直接可改。
- 说明：浏览器整标签关闭的 beforeunload 对话框无法自定义文案；E2E 验证 dialog 类型为 beforeunload 并且 dismiss 后页面仍在。真实原生权限框不由无头点击，用 CUA 验证。

### 文档
- 新增 docs/17-v0.4.0-drop-static-permissions-readers.md；更新 README、docs/01、02、03、04、06；发布包 release/folio-desk-0.4.0.zip（旧 0.3.1 包删除）。

## 2026-12-31 深夜 v0.4.1（旧 bundle 误用修复 + 零复制文件索引工作区）

### 用户反馈与诊断
- 仍报保存设置卡住、普通网页拖放不生效、浏览器无权限确认；打开文件时拖入文件夹无三栏；PPT 图片不渲染；附 Edge `edge://extensions/errors` 截图（@D:\WorkFiles\error.txt 实际为 0 字节，按截图处理）。
- 截图堆栈 app-CzbrsCN6.js ≠ 当前 v0.4.0 dist 入口 app-CA3G9wSN.js；Edge Secure Preferences 显示扩展路径当前 dist、service worker 0.4.0、active host permissions 静态 http/https。结论：扩展主体已更新，但打开的 Folio Desk 标签页仍是旧 v0.3.x bundle，其失效 chrome.runtime 导致 getURL/passive preventDefault/highlight 警告，旧权限流程导致卡住；新页面并未执行。

### 实施
- 升级自愈：background `onInstalled` 无条件 reconcileDropScripts(true)+reloadExistingOnUpdate()，无旧 tab 才 openOnBoot；main.tsx 2s+focus 检查 chrome.runtime.id/getURL，失效 reload；drop-main 顶部 runtime guard。
- 控制台：highlight.ts 在 highlightElement 前将已有 children flatten 为 textContent，清除 highlight.js unescaped HTML 警告；v0.4.0 已用非 passive wheel 修复 passive preventDefault；警告探针 markdown-lab 后 warnings=[]。
- 零复制：新增 src/app/workspace/indexWorkspace.ts（IDB `folio-desk-index-workspaces`；IndexDirectoryHandle 虚拟根）；WorkspaceState.kind 增 `index`；newTab zone 单文件/多项目不再 OPFS copy，而是 save handles→chrome.tabs.create(app.html?indexWorkspace=id)；App boot 读取→adopt index→单文件自动 openFile；saveTab 对 handle 检查/请求 readwrite 权限后写回原文件，toast“已保存到原文件”；索引 UI pill/eyebrow；adopt 跳过 lastWorkspace；顶层新建/删除仅内存映射。
- 保留：单 folder newTab 原文件夹 local（v0.4.0）；global 网页拖放副本；import zone 显式复制。移除 App 内旧 collect/write OPFS newTab copy imports；dropHandles 的 collect 仍未删除但 App 不用。
- 版本 0.4.1（package/lock/manifest）；旧 0.4.0 zip 打包后删除；新 release/folio-desk-0.4.1.zip。

### 验证
- Vitest 63 passed / 8 files；Rust 8 passed 未改；Playwright 全量 13 passed（约 1.8 分钟，17322 Companion）；app-drop-zones newTab 单文件断言改“文件索引/原文件不复制”。
- 有头 CUA 验证 index 工作区写回：拖入原文件.txt→新标签 topbar 文件索引/侧栏文件索引·原文件不复制；Ctrl+End 输入 INDEX-WRITE-CHECK、Ctrl+S→Edge 原生“保存更改”提示→CUA UIA Invoke→UI“已保存到原文件：原文件.txt”、dirty=0、磁盘原文件两行含 INDEX-WRITE-CHECK；未产生副本。
- 警告探针：带代码块 Markdown 打开后 console warning/error=[]。

### 文档
- 新增 docs/18-v0.4.1-stale-page-index-workspace.md；更新 README、docs/01、02、03、04、06。

## 2026-12-31 夜 v0.4.2（保存不再等待任何标签注入 + HTML 本地 CSS/图片内联）

### 用户反馈（确认版本已 v0.4.1 后）
- 保存设置仍卡住、浏览器无提示；HTML 文件默认连 CSS 都不加载；直接往普通浏览器页面拖文件/文件夹仍无法调出插件。

### 根因与修复
- 保存卡住剩余阻塞：`saveSettingsFromDialog` await `syncDropScripts(..., injectOpenTabs=true)` → await `injectIntoOpenTabs` → `chrome.tabs.query` + `Promise.all(chrome.scripting.executeScript every http/https tab)`。活跃测试 profile 73ms，但睡眠/无响应标签会让 executeScript pending，Promise.all 永不 resolve。background onInstalled 也先 await reconcile 才 reload 旧页。
- 改为保存只 await storage.set，设置 state/toast/close 立即；syncDropScripts fire-and-forget；register/unregister 后立刻 resolve，injectOpenTabs 后台执行；withTimeout：tabs.query 3s/每 tab executeScript 2.5s；background 先 reload 再后台 reconcile。
- HTML CSS 根因：srcdoc 相对 URL 解析到 chrome-extension://<id>/，找不到工作区文件，仅内联 style 有效。
- 新增 `src/app/viewers/htmlResources.ts`：prepareHtmlPreview DOMParser；link stylesheet → style（CSS @import 递归≤4，url() 字体/背景转 data URL）；inline style/style 属性重写；src/poster/srcset 转 data URL；返回 loaded/missing。HtmlViewer 接 workspaceHandle、effect 先 withoutScripts 再 prepare；静态 srcdoc 与 sandbox postMessage 均用 preparedHtml；`.preview-resource-note` 显示内联/缺失（缺失 title）。
- CSS 加 `.preview-resource-note` 单行省略；ViewerHost 传入 workspaceHandle。
- 版本 0.4.2；新增 E2E `html-resources.spec.ts`（create CSS+HTML→阅读→computed style/body bg/内联提示）；测试 console error 过滤仅 Playwright frameLocator sandbox helper 日志。

### 验证
- Vitest 63/8；Rust 8 未改；Playwright 全量 **14 passed（1.4m）**，含原 13 回归。
- 控制台警告探针仍 []；HTML CSS E2E 通过。
- 真实用户 Edge（CUA 观察）：v0.4.1 当前工作区 Answer 打开 index.html/css/book.css 等；确认版本后仍报告保存卡住，与上述 await 注入假设一致。修复后应由用户 reload 扩展 v0.4.2 再测。

### 文档
- 新增 docs/19-v0.4.2-nonblocking-save-html-resources.md；更新 README、docs/01、02、03、04、06。
