# Folio Desk 架构设计

> 开发前版本，实施后随开发日志同步修订。

## 1. 总体架构

```
┌──────────────────────────── Edge 浏览器 ─────────────────────────────┐
│ Manifest V3 扩展                                                      │
│                                                                      │
│  background service worker (极小、会被浏览器挂起/唤醒)                │
│    onStartup / onInstalled → 读取设置 → tabs.create(app.html)         │
│    action.onClicked → 打开或聚焦 app.html                            │
│                                                                      │
│  app.html  (扩展页面, chrome-extension://<id>/app.html)               │
│   ├─ React 外壳：标题栏 / 工作区切换 / 标签栏 / 状态栏                 │
│   ├─ Explorer：句柄树、懒加载、右键菜单、文件操作                      │
│   ├─ Settings：内存草稿 → 显式保存 chrome.storage.local              │
│   ├─ Viewers（React.lazy / import() 动态路由）                        │
│   │    ├─ Text/Code  → CodeMirror 6（按语言动态 import）              │
│   │    ├─ Markdown   → Rust WASM (pulldown-cmark + ammonia)           │
│   │    ├─ HTML/SVG   → 代码镜像 / sandbox iframe                      │
│   │    ├─ Image      → <img> + 缩放旋转                               │
│   │    ├─ Video/Audio→ <video>/<audio> object URL                     │
│   │    └─ Office     → docx / exceljs / JSZip                         │
│   └─ 浏览器能力                                                       │
│        File System Access（FileSystemDirectoryHandle）                 │
│        IndexedDB（工作区句柄、最近列表）                               │
│        chrome.storage.local（设置）                                   │
└──────────────────────────────────────────────────────────────────────┘

没有后台 HTTP 服务、没有固定端口、没有远程脚本/CDN。
```

## 2. 为什么主体是“扩展自己的页面”，而不是 content script？

- 只有扩展页面能同时使用 File System Access API、`chrome.storage`、WASM、动态模块、IndexedDB 句柄存储，并且拥有独立 CSP。
- content script 无法直接访问 Chrome 扩展 API 的全部能力，且注入到用户网页中会遇到 CSP、样式冲突、内存驻留问题。
- 所有主要功能集中在一个受控页面里，便于按标签卸载资源和统一测试。
- **v0.3.0 的例外**：只有可选的网页拖放接管使用一个很小的 content script（`drop-main.js`，默认不注册）。它不承担编辑/查看，只读 drop 的 `File` 快照，并把它们交给扩展来源的 `drop-receiver.html` 写成 OPFS 副本；真正的文件系统、查看器与保存逻辑仍在 `app.html`。跨来源不传 `FileSystemHandle`（会被丢弃），避免句柄绑定来源与页面生命周期导致的中断/并发写问题。

## 3. 目录结构（开发前规划）

```
folio-desk/
  docs/
    01-requirements.md
    02-architecture.md
    03-testing-and-pitfalls.md
    04-development-log.md
  wasm/md-engine/            Rust Markdown→HTML 引擎，独立 cargo 工程
    Cargo.toml  src/lib.rs
  src/
    background.ts            MV3 service worker
    app/
      main.tsx  App.tsx  app.css
      components/            通用对话框、菜单、通知、图标等
      workspace/             类型、路径工具、句柄访问、文件操作、IndexedDB、OPFS 示例
      viewers/               路由 + text/markdown/html/image/media/office 查看器
      settings/              设置类型/默认值/校验/存储/对话框
      lib/                   带单测的纯函数、debounce 等
    generated/md-engine/     wasm-bindgen 产物（构建时生成，纳入产物但可由脚本重建）
  tests/                     Vitest 单元测试、Playwright 扩展端到端测试
  scripts/                   构建、WASM 编译、图标生成、打包脚本
  public/
    manifest.json   icons/   静态复制到 dist
  app.html  vite.config.ts  tsconfig.json  package.json
```

## 4. 文件访问模型

### 4.1 授权与句柄

- 拖放：`DataTransferItem.getAsFileSystemHandle()`（在 `drop` 事件同步阶段先对所有 item 调用并收集 Promise），必须接受目录句柄。拿到的是 `FileSystemDirectoryHandle`，可在页面生命周期内读写。
- 选择：`window.showDirectoryPicker({ mode: 'readwrite' })`，同样返回目录句柄。
- 持久化：把目录句柄存入扩展 origin 的 IndexedDB（`workspaces` store）。**不复制文件到 IndexedDB**，只保存句柄引用。
- 重新连接：读取句柄后先 `queryPermission({mode:'readwrite'})`；`granted` 可直接使用，`prompt` 必须由用户点击后调用 `requestPermission()`。浏览器可能在任何时候要求重新确认，这是安全边界。
- 示例工作区：`navigator.storage.getDirectory()` 的 OPFS 目录，适合新用户和自动化测试。可新建/编辑/删除，数据只存在扩展存储里。

### 4.2 路径与句柄

应用内部用 `/` 分隔的**相对工作区路径**，例如 `docs/notes.md`，根为空字符串/`/`。所有相对链接经 `normalizePath()` 规范化，`..` 不得越出根。通过逐级 `getDirectoryHandle()`/`getFileHandle()` 解析，不使用扩展无法访问的 `file://` 绝对路径。

### 4.3 读写原语

- 读：`handle.getFile()` → `File`；文本用 `file.text()`；二进制可 `arrayBuffer()` 或 `file.stream()`。
- 写：`createWritable()` → `write()` → `close()`。文本统一 UTF-8；保留换行原样。
- 新建：`getDirectoryHandle(name,{create:true})` / `getFileHandle(name,{create:true})`（要防重名，先用 entries 检查）。
- 重命名/移动：优先 `handle.move(newName)`（若该 Edge 支持）；否则递归复制到新名字后删除源。复制文件用 `file.stream().pipeTo(writable)`，避免整文件驻留内存。
- 删除：`parent.removeEntry(name,{recursive: isDir})`。先弹确认框，UI 文案提示不可恢复。
- 内部剪贴板：保存 `{mode:'copy'|'move', paths}`；粘贴时解析源、检查目标重名，复制/移动并刷新受影响目录。

### 4.4 并发与刷新

- 所有写操作串行化（`workspaceBusy` 锁），避免双击重复触发。
- 操作后刷新受影响目录的缓存并递增 `treeRevision`，侧栏重绘。
- 若删除/重命名涉及已打开标签：先保存提示；路径映射更新或关闭相应标签，避免对旧句柄的误写。

## 5. 查看器路由与按需加载

### 5.1 类型判定

`src/app/lib/fileKinds.ts`（纯函数、单测）负责：扩展名 → 类别 → 默认查看模式。

优先级：已知 Office（docx/xlsx/pptx） → 图片（含 svg） → 音视频 → Markdown → HTML → 已知文本/代码 → 未知文件做 NUL 字节/UTF-8 试探（有限读取） → 二进制不支持。

### 5.2 懒加载

- 主 bundle 仅 React、图标和壳；`React.lazy` 加载各 Viewer。
- CodeMirror 基础库与当前文件语言包（如 `@codemirror/lang-javascript`）分别动态 import；不预加载未使用语言。
- Markdown WASM glue 在第一次打开 Markdown 时 import；初始化后复用一个实例。关闭所有 Markdown 标签时可考虑释放视图，WASM 模块缓存在 JS 模块层，占用固定且有限。
- `highlight.js` 仅在 Markdown 中存在 fenced code 且设置开启时加载；只保留一次。
- Office 引擎：首次打开相应类型才加载；关闭对应标签后 React 卸载视图、撤销 object URL；文档模型留在组件的内存中，关闭即释放。
- 标签切换时只渲染活动标签的正文，其他标签仅保留路径/内容/脏标记。截图和后续内存自测将验证。
- 首屏不执行任何 `.docx/.xlsx/.pptx` 相关代码；构建输出用独立 chunk 体现。

### 5.3 标签状态模型

```ts
type OpenTab = {
  id: string; path: string; kind: FileKind; mode: 'read'|'edit';
  handle: FileSystemFileHandle; dirty: boolean; text?: string;
  buffer?: ArrayBuffer; size: number; lastSavedAt?: number;
};
```

- 文本类在打开时以文本载入并放入 `text`；读取未保存状态。二进制查看直接用 `File` 引用（不复制）生成 object URL。
- 保存：编辑缓冲区写回 handle，成功后 `dirty=false`；失败保留脏标记并显示错误。
- 自动保存（若开启）：内容变化后防抖 1200ms；保存中/失败不重复覆盖。

## 6. Rust Markdown 引擎

- crate `folio-md-engine`：`#![forbid(unsafe_code)]`，依赖 `pulldown-cmark`（CommonMark + GFM 选项）与 `ammonia`（HTML 白名单清洗），`wasm-bindgen` 导出 `render_markdown(source, breaks, allow_raw_html) -> String` 及 `engine_version()`。
- 输入：UTF-8 文本；输出：安全的 HTML 片段（不包 `<html>`）。
- 开启原始 HTML 时使用 ammonia 允许常见排版标签并补充 `rel="noopener noreferrer"`；关闭时忽略原始 HTML 事件。链接协议白名单由 ammonia 处理。
- JS 侧：拿到 HTML 后只交给受控容器；在放进 DOM 前用 `DOMParser` 遍历节点，重写相对图片和链接，避免直接信任字符串。文件路径与 alt 文本一并转义。
- 构建：`cargo build --target wasm32-unknown-unknown --release` → `wasm-bindgen --target web`；生成物放 `src/generated/md-engine/` 并由 Vite 打包。构建脚本支持跳过（使用已生成产物）。
- CSP：`script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`。

## 7. Office 子方案

### 7.1 XLSX
- ExcelJS 动态加载（本地 vendor 脚本，避免 Node polyfill 打包问题）。读取 workbook 的 worksheets，按行列建立网格；输入写回 `worksheet.getCell(r,c).value`。
- 单元格显示：公式显示为 `=...`；数字/日期/富文本/超链接统一转安全字符串。保存用 `workbook.xlsx.writeBuffer()` 写回。限制行列规模，避免超大表渲染卡顿。

### 7.2 DOCX
- 阅读：`docx-preview.renderAsync(arrayBuffer, container, styleContainer)`；只读容器。
- 编辑：`mammoth.convertToHtml({arrayBuffer})` 得基础 HTML → contenteditable；保存时遍历节点构造 `docx` 的 Paragraph/TextRun（支持标题、粗体、斜体、下划线、列表、简单链接；表格/图片/复杂样式降级为文本或忽略）。
- 首次保存前弹确认；建议“下载副本”。不承诺完整 OOXML 往返。

### 7.3 PPTX
- JSZip 解压；`ppt/presentation.xml` 取 `p:sldSz`，`ppt/_rels/presentation.xml.rels` 与 `sldIdLst` 得幻灯片顺序与路径。
- 每页用 DOMParser 解析 `<p:sp>` 形状的 `<a:xfrm>` 位置与 `<a:t>` 文本，生成近似画布（说明不是高保真渲染）。按需加载 JSZip。
- 编辑文本框内容写回对应 `<a:t>` 并重新压缩为 xlsx？—— 更正：重新压缩为 pptx；动态加载/卸载。此方案不改动未编辑的 XML 部件。

## 8. 设置存储

- 类型 `Settings`，默认值集中定义，带 `version`。读取 `chrome.storage.local.get('settings')` 与默认值合并并逐字段校验；写入 `chrome.storage.local.set({settings})`。
- 对话框：`useState({...settings})` 草稿；取消丢弃；保存前 `normalizeSettings(draft)`，成功后更新应用 context。没有文件系统写入路径接触设置。
- `autoOpenOnStartup` 由 background 每次 onStartup 读取；其余由 app 读取。主题通过 `document.documentElement.dataset.theme` 应用。
- 清理最近工作区是显式危险操作，只删 IndexedDB 句柄记录，不删磁盘文件。

## 9. 安全设计

- 最小权限：`storage`, `unlimitedStorage`?, `tabs`（查询/创建自己的工作台标签）；无主机权限、无 downloads、无 nativeMessaging（当前阶段）。
- 文件名渲染用 React 文本转义，不用未清洗 `innerHTML`。
- 用户文件内容（Markdown HTML、文件名等）视为不可信数据；Markdown 走 Rust+ammonia；HTML preview 在 sandbox iframe 中；SVG 通过 `<img>` 不执行脚本。
- 相对路径统一规范化，解析工作区文件时不允许越界；不使用用户拼出的 `file://` URL。
- 不在 console 打印用户内容。
- 依赖上锁 `package-lock.json`，构建从本地 node_modules 打包，不加载 CDN。

## 10. 测试策略

- 单元：Vitest（Node 环境）覆盖纯函数。
- 组件/路由：如时间允许，用 Testing Library 或 Playwright 直接覆盖；核心交互由 E2E 实测。
- E2E：Playwright 启动 Edge，`--load-extension=dist`，专用 user-data-dir；首先在“示例工作区”自动测试；真实本地目录拖拽/选择器和可视化由 CUA 桌面人工测试完成（不使用个人配置目录）。
- 打包验收：Edge `edge://extensions` 加载 `dist`，无 CSP/控制台错误；`npm run build` 与 `npm test` 可重复；WASM 已随包附带。

## 11. 决策记录

| 决策 | 理由 |
|---|---|
| 不用常驻本地 Node/Python 服务 | 用户明确不要端口服务；MV3 扩展页可直接用 File System Access 与 WASM |
| 不把文件复制进扩展存储（除 OPFS 示例/Office 编辑缓冲） | 直接编辑原文件；避免隐私与磁盘翻倍 |
| Rust 仅承担 Markdown 核心 | UI/FS/Office 生态在 TS 更成熟；安全关键的 HTML 生成放 Rust，满足可测试、无 unsafe 的偏好 |
| Office 用浏览器库的“基础编辑”而非 LibreOffice 集成 | 保持“不弹窗、不装服务、离线”的约束；保真度限制写入 UI 和文档 |
| 标签切换卸载 viewer | 控制内存上限；内存不为后台标签常驻 |

## 12. 实施后更新（2026-12-30，v0.1.0）

本节记录最终实现相对开发前设计的变化与落地细节，以上设计基线仍保留用于追溯。

### 12.1 实际代码位置

- 项目根目录就是 GitHub `WebExplorer` 仓库根（不再是外层再套一个未命名的文件夹）。实际结构见 [README](../README.md#目录结构实际) 与 [开发日志](04-development-log.md)。
- `src/app/App.tsx` 是唯一的状态编排层：工作区/树、标签、文件 CRUD、对话框、拖放、Ctrl+S、自动保存、主题应用、剪贴板。
- `src/app/lib/` 的纯函数负责路径与链接规范化、类型/语言识别、XLSX 单元格值解析，均有 Vitest 单测。
- `src/app/workspace/fs.ts` 是 File System Access 原语层；`recent.ts` 存句柄/上次工作区；`demo.ts` 在 OPFS 中生成示例工作区。

### 12.2 实际查看器与加载方式

| 类型 | 实际实现 | 加载/资源策略 |
|---|---|---|
| Markdown | `MarkdownViewer` → Rust `folio_md_engine` WASM（pulldown-cmark + ammonia）；渲染后用 DOM 遍历重写相对图片/链接；heading 自动 slug 做页内锚点 | `React.lazy` + `init()` 首次打开 md 才加载 WASM；高亮库按需 |
| HTML | `HtmlViewer`：无脚本时 `srcdoc` + 剥离 `<script>` + `sandbox=""`；脚本开启时使用 `sandbox-html.html` sandbox 页面，经 `postMessage` 接收 HTML，文档内脚本在无扩展权限的 opaque origin 中运行 | 静态/动态 iframe 用不同 React key，防止复用导致协议监听/状态异常；`onLoad` 作为 ready 兜底 |
| 文本/代码 | CodeMirror 6；基础扩展 + 按扩展名动态 import 语言包；`@codemirror/legacy-modes` 补 Shell/PowerShell/TOML | TextViewer 单独 chunk；语言包懒加载；切换标签实例销毁 |
| 图片/SVG | `<img>` + object URL，zoom/rotate/checker；SVG 在编辑模式使用 CodeMirror XML，切换到图像时 blob 取当前 text buffer（不仅是磁盘旧文件） | 切标签 revoke object URL |
| 视频/音频 | 原生 `<video>/<audio>` object URL；失败时解释 Edge 编解码限制 | 无 ffmpeg/PotPlayer 依赖；设置可控制自动播放 |
| DOCX | `DocxViewer`：`docx-preview.renderAsync` 阅读；编辑模式 `mammoth.convertToHtml`（官方浏览器 bundle 动态 `<script>` 加载）→ contenteditable → `docx` 重建；保存前二次警告确认 | docx-preview 在打开 docx 时动态 import；mammoth 在首次切编辑时加载；`docx` 仅保存时加载 |
| XLSX | `XlsxViewer`：ExcelJS 动态 import；`tab.draft.edits` 保存可序列化的单元格编辑（`sheetId:row:col → raw`）；关闭/切标签后可从原始 bytes + edits 重建 | ExcelJS（约 937 KB min）只在打开 xlsx 时加载；网格 200×40 上限 |
| PPTX | `PptxViewer` + `pptxOps`：JSZip 解析 OOXML，近似画布（纯色背景、文本框、字号/颜色/对齐/锚点）；编辑已有文本节点存 `slidePath#nodeIndex → text`；保存仅替换对应 `<a:t>` 并重新压缩，不改其他部件 | JSZip 仅在打开 pptx 时加载；没有图片/图表/动画/母版高保真 |

### 12.3 文件操作实际行为

- `renameEntry` / `moveEntry` 优先尝试原生 `FileSystemHandle.move()`；若浏览器不支持或抛非权限类错误，回退到递归复制后删除。跨目录复制用 `file.stream().pipeTo(writable)`；目标已存在时抛 `EntryExistsError`，不静默覆盖。
- 重命名/移动后，`handlePathChange()` 重新解析受影响标签页的句柄并改写路径，同时把 `expanded` 集合映射到新路径；删除路径下已打开的标签会被关闭（若有脏修改在删除确认中明确警示）。
- 当前文件树没有虚拟滚动；复制/移动超大目录可能较慢，有 busy 提示，但没有取消按钮。
- 编辑设置草稿：`SettingsDialog` 的 `draft` 仅存在于组件 state；只有 `saveSettingsFromDialog` 调用 `chrome.storage.local.set`。`settingsReady` 仅用于状态栏提示，不写工作区。

### 12.4 设置最终字段

`autoOpenOnStartup`、`restoreLastWorkspace`、`theme`(system/light/dark)、`accent`(ink/teal/amber/rose)、`editorFontSize`(11–24)、`tabSize`(2/4/8)、`wordWrap`、`lineNumbers`、`closeBrackets`、`highlightActiveLine`、`autoSave`（仅文本类，1.2s 空闲）、`markdownBreaks`、`markdownRawHtml`、`markdownHighlight`、`htmlScripts`、`videoAutoplay`、`confirmDelete`。`normalizeSettings` 对损坏值逐字段回退默认值。

### 12.5 安全设计落地

- manifest 权限最终只有 `storage`；无 host permissions、无 `tabs` 权限（用 `chrome.runtime.getContexts` 查找已打开工作台）；固定扩展 public key 使 ID 稳定为 `jchlncoapcmkdcaemjcjdelhenkdgjhl`。
- 扩展页 CSP：`script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; base-uri 'self'; form-action 'self'`。sandbox CSP 允许内联用户脚本，但页面为 MV3 sandbox page，无扩展 API。
- Markdown WASM crate `#![forbid(unsafe_code)]`；Rust 原始 HTML 过滤 + ammonia 白名单；随后 JS 侧通过 `template.innerHTML` 前对相对图片/链接做重写。因安全消毒器默认移除 `class`，已显式允许 `code` 的 `class`（用于 language-* 高亮）并加单测。

### 12.6 内存结论修订

设计里“关闭标签即释放”准确表述为：**查看器 DOM/组件与 object URL 会卸载/撤销，但浏览器对动态 import 的 JS 模块缓存无法被页面卸载**。实测从欢迎页开启到打开 Office 后 JS 堆仍为个位数 MB；强制 GC 可回收大部分临时对象。不要向用户宣称“关闭后进程内存立即回到打开前”；见 [测试报告](06-test-report.md#3-按需加载与内存抽样)。

### 12.7 未进入本版本的架构项

- Native Messaging 伴随程序 / `potplayer://` 调用、ffmpeg.wasm：未实现，当前仅在路线图中；浏览器内无绝对路径和无本地进程权限是硬约束。
- 终端/PowerShell/Vim 集成：仍为后续 P3 调研项，不存在隐藏的命令执行/本地端口。

## 13. v0.2.0 架构增补（2026-12-30）

### 13.1 全屏 Explorer

- `src/app/App.tsx` 增加 `explorerMode` 与 `fsRevision`：工作区建立/最后一个标签关闭时 `showExplorer=true`；打开文件置 `false`。编辑器顶栏“资源管理器”开关，全屏页“返回编辑标签”。
- 全屏页 `src/app/components/ExplorerView.tsx` 是独立组件，直接经 `getDirectoryAt/listDirectory/getFile` 读取**当前目录**，为文件补充 `size/lastModified` 元数据；它不复制任何写入实现，所有新建/重命名/复制/剪切/粘贴/删除/打开/保存仍走 App 原有回调。
- 文件变更统一由 `reloadTree()` 递增 `fsRevision` 触发 ExplorerView 重新加载；ExplorerView 也维护本地刷新 token。多选批量删除新增 `deleteEntriesWithConfirm(entries)`，单条删除复用同一路径。
- 键盘快捷键在 ExplorerView 挂载期间用 window keydown 监听；焦点在输入框/模态框/右键菜单时不触发。右键目录在 ExplorerView 的“打开”由 `openContext(entry,event,openDirectory?)` 的第三参回调进入目录。
- 性能边界：未实现虚拟列表；当前目录每个文件一次 `getFile()` 取大小/时间；全屏页重挂载时从根目录开始。

### 13.2 PDF

- 依赖 `pdfjs-dist 6.5.438`（`pdfjs-dist/build/pdf.worker.min.mjs?url` 经 Vite 输出为本地 worker 资源）；`PdfViewer` 在打开 `.pdf` 时才动态加载 `PdfViewer` chunk 与 pdf.js chunk。
- 字体/CMap/wasm 复制到 `public/pdf/{standard_fonts,cmaps,wasm}`，通过 `chrome.runtime.getURL` 传给 `getDocument({data,cMapUrl,standardFontDataUrl,wasmUrl})`；worker 在本地加载，符合扩展 CSP（新增 `worker-src 'self'`）。
- `PdfPage` 每页自带 IntersectionObserver（root 为 `.pdf-scroll`，`rootMargin:900px`）；仅在近视口时渲染 canvas，离开后清理 render task 并**条件卸载 canvas**，留下按宽高比计算的占位 div；缩放/旋转/每行列数改变会改变宽度并重绘近视口页。
- `PdfViewer` 通过 ResizeObserver 获取 `.pdf-scroll` 宽度，按 `(innerWidth - 2*padding - gap*(columns-1))/columns * zoom` 计算每页宽度，`gridTemplateColumns` 真正设为 1/2/3 列（不是把 3 页缩成一张图）。
- PDF 文件归类新增 `kind='pdf'`，默认只读；App 单独保存 `tab.file`，不读入文本缓冲。

### 13.3 Notebook + Companion

- `.ipynb` 归 `kind='notebook'`，默认阅读（`NotebookViewer`），可切换到 JSON 源码（TextViewer + CodeMirror json）。App 对 notebook 仍按文本读取/保存，上限 8 MB；读取解析失败展示错误提示且可切源码修复。
- `NotebookViewer` 的 `KernelOutput` 渲染只接受受控类型；HTML 输出在 `sandbox=""` iframe 中，不执行脚本。CodeMirror 未加载时用 highlight.js（与 Markdown 代码块共享按需实例）。
- Companion 是独立 crate `companion/`：Rust std TcpListener + 每连接一个线程 + `Arc<Mutex<AppState>>`，依赖仅 `serde`/`serde_json`；`#![forbid(unsafe_code)]`。`Kernel` 持有 Python worker 的 stdin/stdout 管道，请求/响应为按行 JSON。`kernel_worker.py` 通过 `jupyter_client` 启动 ipykernel；不依赖固定内核端口（ZMQ 由 Jupyter 自己选择）。
- API/Origin：manifest 仅增加 `host_permissions:["http://127.0.0.1/*"]`（Chrome match pattern 不支持端口，实际仅访问 loopback）和扩展页 CSP `connect-src ... http://127.0.0.1:*`；Companion 默认监听 `127.0.0.1:17321`。Chrome 扩展 host-permission fetch 可能不带 Origin → 服务器允许缺失 Origin；**带 Origin 时必须是配置的扩展 ID**，否则 403；预检返回固定 allow-origin，不返回 `*`。
- 生命周期：Companion 手动运行（不注册服务/启动项）；浏览器打开 .ipynb 时 `NotebookViewer` 调 `/api/health`+`/api/kernel/start`（设置 `notebookAutoStartKernel` 默认 true），内核常驻该 Companion 直至页面“关闭内核”或 Companion 退出；关闭 Notebook 标签不自动停内核（设计取舍：内核可复用；显式停止按钮/退出 Companion 释放）。`workdir` 默认 companion 目录；浏览器无法把 FileSystemHandle 的真实路径传给内核。
- 安全边界：Rust 层只发射 JSON 行到 worker，不执行代码字符串；Companion 不开放文件/任意进程 API。真正代码执行需用户在 Notebook 点击运行；Notebook 输出不会写回文件。

### 13.4 Office 小改进与评估

- `docxOps.collectRuns` 增加 `<u>/<ins>` → docx `UnderlineType.SINGLE`；`XlsxViewer` 的单元格输入支持 ↑/↓ 在同列相邻行间切换焦点（Enter 仍向右）。
- 调研（仅查询 crates.io/GitHub，不复制代码）：Rust 文档库以生成/解析为主（如 `docx`、`rust-docx`、`pptx-rs2`、`xlsx-intact` 等），缺少能在浏览器中直接替换的完整高保真编辑器；故本版保留成熟浏览器库，不引入 LibreOffice/WPS 服务。开源文件管理器（`Koimsurai/Arke`、`gelenmedya/rustyfiles`、`shadijhade/glint`）只作为标签/导航/搜索/多选等交互参考，没有复制其代码。

### 13.5 版本/发布

- 版本 0.2.0 贯通 package.json、package-lock.json、manifest.json、companion Cargo；扩展 ID 不变。
- `onInstalled(reason='update')` 尝试 `chrome.tabs.reload()` 旧 app 标签；若不存在则走 autoOpen。顶部/状态栏显示运行中扩展的 manifest 版本，用户能看到旧版/新版。
- 发布 zip 由 `scripts/package.mjs` 生成，含 `folio-desk/` 扩展、`companion/` 运行时、README；旧 0.1.0 包删除。

## 14. v0.2.3 架构增补：Markdown 数学公式

- **Rust 解析阶段**：`wasm/md-engine` 启用 `pulldown-cmark::Options::ENABLE_MATH`，`$...$`/`$$...$$` 会生成 `Event::InlineMath`/`DisplayMath`，默认 HTML writer 输出 `<span class="math math-inline|display">escaped LaTeX</span>`。`ammonia::Builder` 新增允许 `span` 的 `class` 属性；公式文本是文本节点，不参与 HTML/强调解析。行内代码与 fenced code 由 pulldown-cmark 自身优先识别，不会成为数学事件。
- **反斜杠定界符预处理**：`src/app/lib/tex.ts` 的 `normalizeTexDelimiters` 在调用 WASM 前扫描源字符串，转 `\(...\)`→`$...$`、`\[...\]`→`$$...$$`；跳过 ```/~~~ fenced code、行内反引号 span、转义反斜杠、未匹配/空内容。无 `\(`/`\[` 时 O(1) 原样返回。`src/app/lib/markdown.ts` 统一调用因此 MarkdownViewer 与 Notebook MarkdownCell 同路径生效。
- **客户端 KaTeX**：`src/app/lib/math.ts` 的 `renderMathElements(root)` 只看 `.math.math-inline|display` 占位符；没有则不 import。首次需要时 `Promise.all([import('katex'), import('katex/dist/katex.min.css')])`，由 Vite 生成 lazy `katex-*.js`、`katex-*.css` 与本地字体（约 1.07MB，无 CDN）。`katex.renderToString(...,{displayMode,trust:false,throwOnError:false,strict:'ignore',output:'htmlAndMathml'})` 替换 placeholder innerHTML，加 `math-rendered`。`trust:false` 阻止 `\href` 等；`throwOnError:false` 保留可读错误；加载失败保留源码文本。
- **集成/样式**：`MarkdownViewer` 在 DOM 插入与 highlight.js 之后 `await renderMathElements`；`NotebookViewer.MarkdownCell` 以 ref + `[html]` effect 调用同一函数，Notebook 其他状态变化不会重写已渲染公式。`app.css` 设置 display 公式块级居中、横向滚动、行内字号；`.katex-display` 的计算 `display:block` 已由 E2E 验证 CSS 动态加载成功。
- **依赖/示例**：`katex@0.19.5`（MIT）加入 package；`markdown-lab.md` 与 demo Notebook 首个 Markdown 单元增加公式示例；已有 OPFS 示例不强制覆盖。Rust 测试 8 个、Vitest 39 个、E2E 8 个均通过（详见 `10-v0.2.3-math.md`）。

### 14.1 v0.2.4 增补：美元公式内侧空白

- pulldown-cmark 的 `can_open`/`can_close` 规则拒绝开 `$` 后、闭 `$` 前的 ASCII 空白，导致常见导出 `$\alpha $`、`$ \alpha $` 显示原文。
- `src/app/lib/tex.ts` 重构为 `transformOutsideCode` + `convertBackslashDelimiters` + `trimDollarMathPadding`：仅当单 `$...$` 内层有首尾空白且 `trim()` 后 `isMathCandidate`（含 LaTeX/运算符或单个拉丁/希腊字母）时去掉边缘空白；`$$...$$` display 保持原样，跳过代码区/转义美元/未配对。货币 `$ 5 and $ 10`、`$ USD $` 不变。示例新增 `($\alpha $ 为实数)`；Vitest 42、Rust 8、E2E 8 通过（`11-v0.2.4-math-padding.md`）。

### 14.2 v0.2.5 增补：KaTeX 解析失败回退

- `src/app/lib/mathRepair.ts` 的 `mathRenderAttempts(latex, displayMode)` 纯函数：原始 → inline 环境安全化（align/align*→aligned、gather/gather*→gathered、alignat/alignat*→alignedat、split/flalign/eqnarray→aligned、multline→gathered、equation/displaymath unwrap）→ 末尾补未闭合 `{` 的 `}` → 组合 → inline 失败再试 display 模式。转义花括号不计数；不可修复命令仍失败。
- `math.ts` 先逐候选 `throwOnError:true`；成功加 `math-repaired`/`math-display-fallback`；全部失败才用 `throwOnError:false` 红色原文 + `math-error` + console.warn。`trust:false` 安全设置不变。
- 关键经验：KaTeX 0.19.5 的 `throwOnError:false` 错误回退不总带 `katex-error` 类，因此 E2E 同时断言 `.math-error`、`math-repaired` 与 KaTeX 输出中无 `#cc0000` 红色样式 span，避免假阴性。CSS 给 inline display-fallback 块级居中。
- 新增 mathRepair 6 tests；demo `markdown-lab.md` 加入行内 align 参数方程；Vitest 48、E2E 8 通过（`12-v0.2.5-math-repair.md`）。

### 14.3 v0.2.6 增补：display math 跨空行

- pulldown-cmark 数学在段落内解析，`$$` 块内的空行会断段导致 `$$` 原样显示。`tex.ts` 新增 `normalizeDisplayMathBlocks`：在 transformOutsideCode 的 plain 段内，按顺序配对未转义 `$$...$$`，将纯空白行序列折叠为单换行；其余字符不变。顺序 `convertBackslashDelimiters` → `trimDollarMathPadding` → `normalizeDisplayMathBlocks`。无空行公式与 inline 数学不受影响。demo 积分块增加空行回归；`tex.test.ts` 10 tests、`mathRepair.test.ts` 7 tests（含 aligned 嵌 equation），Vitest 51；E2E 8 通过（`13-v0.2.6-display-math-blank-lines.md`）。

### 14.4 v0.2.7 增补：裸 `\mathop` 运算符

- 用户公式 `...\mathop \bigcup }\,=\Omega $`；v0.2.4 trim 已识别为 inline math，但 KaTeX 0.19.5 报 `Got function '\bigcup' with no arguments as argument to '\mathop'`。`mathRepair.ts` fallback 候选在 `repairEnvironments` 末尾用正则把 `\mathop` 后可选空白、非 `{` 的单个 token（命令/单字符）包成 `\mathop{token}`；`\mathop{...}` 不变。新增用户原式 unit test（mathRepair 8 tests）与 demo/E2E 示例（inline 6、math-repaired 2）；Vitest 52、E2E 8 通过（`14-v0.2.7-mathop-operator.md`）。

## 15. v0.3.0 架构增补：可选网页拖放与 OPFS 副本

- **权限/注入**：manifest 增加静态 `scripting` 权限与 `optional_host_permissions: ["http://*/*","https://*/*"]`；`host_permissions` 仍仅 `http://127.0.0.1/*`。`drop-main.js` 在 `public/`，不是静态 manifest content script，只有用户保存 `browserFileDrop=true` 并授予可选权限后，`src/shared/dropAccess.ts` 才通过 `chrome.scripting.registerContentScripts` 注册（隔离世界、`document_start`、`persistAcrossSessions:true`、仅顶层 frame）。开启时尽力向已打开 http/https 标签 `executeScript` 注入，无需刷新；`permissions.onRemoved` 会让 background 重新核对并注销。关闭流程：保存设置（storage change 让已加载脚本 `active=false`）→注销→`permissions.remove`。
- **拖放输入**：content script 以 capture 监听 `dragenter/dragover/drop`，判断受信 `Files` 拖放并 `preventDefault + stopImmediatePropagation`，显示封闭 Shadow DOM 提示层；Shift/Alt 时放行。`drop` 内**同步** `window.open(drop-receiver.html#token=<uuid>)` 以保留用户激活；同时同步抓取 `DataTransferItem.webkitGetAsEntry()`/`getAsFile()` 快照，再在 receiver ready 后递归读取 `FileEntry`/`DirectoryEntry`。上限：500 文件、300 MB、2000 目录、32 层最深。
- **跨来源交接**：receiver 是扩展来源的普通页面（Vite 入口 `drop-receiver.html`，不依赖 React）；它向 opener 发送 `folio-drop-ready`，content script 只以 `File[]` + 相对路径/dirs 发回 `folio-drop-files`。实测 `File`/`ArrayBuffer` 可跨来源 `postMessage`，`FileSystemHandle` 不可（会被静默丢弃；`runtime.sendMessage` 只做 JSON 也丢方法）。`pagehide`/超时/错误都只影响本次 token；发送前校验 `event.source===window.opener`、token、http/https 来源。
- **磁盘布局**：`navigator.storage.getDirectory() → folio-drop-imports/<uuid>/`。接收页 `src/drop-receiver/main.ts` 用 `src/shared/dropImport.ts` 做路径逐段规范化/Windows 名检查/重复与目录-文件祖先冲突检查；逐目录 `create:true`，逐文件 `createWritable`；任一失败 `removeEntry(id,{recursive:true})`。元数据（name/fileCount/autoOpenFile/totalBytes/importedAt）只在成功后写 `chrome.storage.session` 的 `folio:pendingDropImport:<uuid>`，然后 `location.replace(app.html?dropImport=<uuid>)`。
- **App 接管**：`App` 启动 effect 在恢复上次工作区之前读取 query 并 `consumePendingDropImport`；成功后用 `WorkspaceState.kind='import'`、id `drop-<uuid>`、名称“拖放副本 · ...”，调用 `adoptWorkspace`；单文件且 `autoOpenFile` 存在则继续 `openFile`，否则留在 Explorer。import 工作区不写 `lastWorkspace`、不进入最近记录，因此刷新/关闭不会留下可并发打开同一副本的入口；原文件/原工作区不受影响。UI：topbar pill“拖放副本”、Explorer 侧栏“拖放导入 · OPFS 副本”、全屏 eyebrow“拖放导入副本 · 原文件未改动”，保存 toast 写“已保存到拖放副本：…”。
- **权限边界**：没有任何远程上传。content script 只读用户本次拖入的 `File` 对象；receiver 不接受任意网页主动调用（只认 opener+token），但恶意来源仍可在用户拖放时把任意其能生成的文件导入为副本——不会获得原文件写权限。`scripting` 是静态权限，可选 host 授权范围是全部 http/https 页面（“任意网页拖放”的必要代价）；v0.3.1 起只在设置中点“授权访问网站…”按钮的用户手势里请求，保存只做快速检查，不等待原生提示。`drop-main.js` 的 `state.active` 跟随 storage change，关闭后现有页面立刻放行事件；已注销的脚本刷新后不再存在。
- **范围**：http/https 顶层网页（不含 edge://、chrome://、新标签页、扩展页面、内置 PDF 阅读器、file://、iframe 内部）。全局拖放只是副本入口，不写回原文件；要写回原文件仍用“打开文件夹”的句柄工作区（`kind='local'`）。

## 16. v0.3.1 架构增补：设置授权与插件内三区域拖放

- **保存设置不等待原生权限**：`App.saveSettingsFromDialog` 对 `browserFileDrop=true` 只调用 `hasDropHostAccess()`；false 时立刻抛错，由设置对话框显示；`syncDropScripts` 仅在已授权时注册。`SettingsDialog` 挂载时检查授权状态，草稿开启时展示权限状态行与“授权访问网站…”按钮；按钮的 click 直接调用 `requestDropHostAccess(30_000)`（`Promise.race` 超时，防止原生 prompt 未响应导致永久 busy），结果保存在 `dropAccessGranted` 状态；等待时设置弹窗 `busy`，超时后恢复并显示检查提示。关闭/取消时若原 `settings.browserFileDrop=false` 会检查并 `revokeDropHostAccess()`，避免试授权残留；保存成功路径直接 `onClose()`，不会撤销。
- **Explorer 三区域**：`App` 在窗口捕获 dragover/drop，按 `[data-drop-zone]` 元素的 `getBoundingClientRect()` 用 `clientX/clientY` 判定目标；`dragenter/dragover` 设置 `hoverDropZone` 高亮，`drop` 把区域传给 `handleDrop`。仅 `workspace && showExplorer` 渲染三栏；其他布局继续显示原单栏提示。`DropZone` = `replace | newTab | import | folder`；没有命中区域时 Explorer 中默认 `newTab`（副本，安全），非 Explorer 中默认 `folder`。
- **覆盖工作区（replace/folder）**：沿用文件夹 handle 流：`getAsFileSystemHandle` → 若有必要 `requestWorkspacePermission` → `saveWorkspaceRecord` → `adoptWorkspace(kind='local')`；`confirmLeaveWorkspace` 保护未保存标签。单文件落此区给出明确引导，不切换工作区。
- **打开新标签页（newTab）**：`src/app/workspace/dropHandles.ts` 的 `collectDropFromHandles` 递归读入 FileSystemHandle（上限与全局拖放相同：500 文件/300 MB/2000 目录/32 层；`showHidden:true` 以保留目录内容）；共享的 `validateDropImportPayload` → `writeDropImportDirectory` 写入唯一 UUID 的 OPFS 副本并返回元数据；`storePendingDropImport` 后用 `chrome.tabs.create(app.html?dropImport=id)` 打开新标签；失败时清理 OPFS 目录/session 元数据。当前标签/工作区不改变；单文件由 App 启动路径自动打开。
- **文件资源管理器（import）**：`ExplorerView` 用 `onDirectoryChange` 把 `currentDir` 同步到 App 的 `explorerDir`/`explorerDirRef`（`adoptWorkspace` 重置）；`handleDrop` 取 `getDirectoryAt(workspace.handle, explorerDir)` 为目标。`copyDropHandlesIntoDirectory` 复用 `copyEntry` 递归复制到目标，先用 `listDirectory(...,{showHidden:true})` 收集现有名称；同名（不区分大小写）用 `uniqueCopyName` 自动改名并计数，toast 报告；不覆盖既有项。它通过 `FileSystemDirectoryHandle.resolve(destDir)` 阻止源文件夹复制到自身/子目录；失败时删除本次创建的顶层名；最后 `refreshWithPath(explorerDir)` 刷新 Explorer/目录树。注意：对 `local` 工作区这是真正的文件拷贝到用户授权文件夹；对 demo/import 则写入 OPFS。
- **共享抽取**：`src/shared/dropImport.ts` 新增 `validateDropImportPayload` 与 `writeDropImportDirectory(…, onProgress)`；`drop-receiver/main.ts` 改用它们，与 App 内 newTab 路径同一校验/写入/清理语义。`dropAccess.requestDropHostAccess(timeoutMs=30000)` 超时后返回 false。
- **测试**：E2E `app-drop-zones.spec.ts` 覆盖三区域 hover/文案/动作、复制内容读回、同名自动 `- 副本`、目录跟随、新标签页文件与文件夹、无权限保存不卡住；`browser-drop.spec.ts` 使用测试扩展副本预授予 host 权限，验证全局路径。

## 17. v0.4.0 架构增补：静态 host 权限、原文件夹新标签、轻量 Explorer、数据阅读与 PPT/图片

> §15/§16 中关于“可选 host 权限、请求权限按钮、30 秒超时、只在全屏 Explorer 显示三栏、newTab 文件夹复制副本”的描述已被本节替代；历史细节保留用于追踪。

- **静态 host 权限**：`public/manifest.json` 的 `host_permissions` 为 `["http://127.0.0.1/*","http://*/*","https://*/*"]`；删除 `optional_host_permissions`。`dropAccess.ts` 删除 `requestDropHostAccess`/`revokeDropHostAccess`；`syncDropScripts(enabled)` 仍只负责动态注册/注销 `drop-main.js` 并注入已打开标签，因 `permissions.contains` 为 true 无需请求。`App.saveSettingsFromDialog` = `saveSettings` → `syncDropScripts(saved.browserFileDrop, saved.browserFileDrop)`；不再 await 原生权限。`SettingsDialog` 删除权限状态/按钮/closeDialog 撤销逻辑，仅保留开关（“推荐”）和静态权限说明。`background.ts` 删除 `permissions.onRemoved` 监听。Edge 的 host 权限提示只发生在扩展安装/重新加载时。
- **三栏覆盖层**：`App` 的条件从 `workspace && showExplorer` 改为 `workspace`；文件打开后的编辑器布局 drag 也显示 `[data-drop-zone]`。
- **newTab 单个文件夹原文件可写**：`importDropIntoNewTab` 检测 `handles.length===1 && handles[0].kind==='directory'` 时走 `queryWorkspacePermission` → 如需要 `requestWorkspacePermission`（Edge 原生“保存更改”气泡）→ `saveWorkspaceRecord` → `chrome.tabs.create(app.html?openWorkspace=<record.id>)`。App boot 读取 `openWorkspace` query，查 `records`，`history.replaceState`，检查权限 granted 后 `touchWorkspaceRecord` + `adoptWorkspace(kind:'local')` 并 return；拖入文件/多项目仍走 `collectDropFromHandles` + OPFS writer + `dropImport`。这使“打开新标签页”的文件夹不再复制副本。CUA 实测已写入原文件。
- **Explorer 轻量列表**：`Row = { entry }`；loading effect 只 `listDirectory`；`SortKey='name'|'type'`；详细信息仅“名称/类型”两列，grid meta 仅类型；移除 `getFile()` enrichment 与 formatModified/size 列。
- **数据阅读**：fileKinds 新增 `data` + `DATA_EXTENSIONS`；defaultMode(data)=read；canToggleMode(data)=true；ViewerHost `case 'data'` → read 时懒加载 DataViewer，edit 时 TextViewer；`lib/dataPreview.ts` 纯解析器；`modeLabels(data)={read:'阅读',edit:'源码'}`；`openFile` textKinds 包含 data。
- **PPTX**：pptxOps `PptxPicture {left,top,width,height,src:string|null,name}` + `slide.pictures`；`slideRelationships` 读 `_rels` 目标并 normalize；`PICTURE_MIME` 支持 PNG/JPG/JPEG/JFIF/GIF/WebP/BMP/ICO/AVIF/SVG；不支持格式保留占位项；parseSlide 异步读取 base64 data URL；SlideCanvas 先图片后文本；PptxViewer `zoom` 25–400（range/按钮/适应宽度），stage-wrap 非 passive wheel Ctrl/Meta；CSS `.pptx-stage{max-width:none}`。
- **图片**：ImageViewer `.image-stage` ref + 非 passive `wheel`（Ctrl/Meta 时 preventDefault + zoomBy(1.12/1.12^-1)）；MIME/IMAGE_EXTENSIONS 新增 APNG/JFIF/JPE/PJP。
- **未保存关闭**：代码未改；`unsaved-close.spec.ts` 补充浏览器 beforeunload `page.close({runBeforeUnload:true})` 对话框断言，文件标签三分支保持。
- **测试与构建**：新增 data-reader.utils/数据阅读 E2E、unsaved-close E2E、app-drop-zones 编辑器布局三栏；browser-drop 不再复制测试 dist，直接用生产 dist；v2-features 更新两列/类型排序。演示 `产品介绍.pptx` 由 python-pptx 添加第 4 页图片示例（`public/demo/files/office/产品介绍.pptx`），E2E 验图片解码/缩放。

## 18. v0.4.1 架构增补：升级后旧页面失效、零复制文件索引

- **旧页面诊断**：用户截图堆栈 `app-CzbrsCN6.js`；当前 v0.4.0 入口 `app-CA3G9wSN.js`。`Secure Preferences` 的 `extensions.settings.<id>` 已为 path `dist`、service_worker_registration_info.version `0.4.0`、active_permissions 静态 http/https。
- **自愈**：`background.ts` `onInstalled`（任意 reason）执行 `reconcileDropScripts(true)` → `reloadExistingOnUpdate()`（runtime.getContexts(documentUrls:[app.html]) → tabs.reload）；`reloaded=false` 才 openOnBoot。`main.tsx` 每 2s/focus 检查 `chrome.runtime.id/getURL`，异常则 location.reload。`drop-main.js` 顶部 `if(!chrome.runtime?.id) return`。`highlight.ts` 先 flatten `block.children` 再 hljs.highlightElement。
- **Index workspace**：`src/app/workspace/indexWorkspace.ts` 新 IndexedDB `folio-desk-index-workspaces/indexes`；record `{id,name,handles,autoOpenFile,createdAt}`；`IndexDirectoryHandle` 内存虚拟根，values async generator、getFileHandle/getDirectoryHandle return original handles、缺省 throws NotFoundError、create throws friendly 不支持顶层新建/removeEntry 只删内存映射。类型 `kind:'index'`。
- **App**：`importDropIntoNewTab` 单 directory → 原 local；其余 top handles → `saveIndexWorkspace` → `chrome.tabs.create(app.html?indexWorkspace=<uuid>)`，**删除了 App 内 OPFS newTab copy 路径**（`collectDropFromHandles/validate.../write.../storePendingDropImport` 不再被 App 使用）；boot query `indexWorkspace` → get record → adopt index virtual root → 单文件 auto `openFile`；`saveTab` 对文件 handle 调 `queryWorkspacePermission`（类型已放宽为 FileSystemHandle），prompt 时在保存手势里 `requestWorkspacePermission`，成功 toast“已保存到原文件”；topbar/侧栏/Explorer eyebrow 加“文件索引”。`adoptWorkspace` 对 index 跳过 lastWorkspace；不进入 recent。
- **保持**：global 网页拖放仍 OPFS copy；import zone 仍显式复制当前目录；文件夹单目录 newTab 仍 local 原文件夹。

## 19. v0.4.2 架构增补：保存不等待注入、HTML 本地资源内联

- **保存路径去阻塞**：`App.saveSettingsFromDialog` 只在 `await saveSettings(next)`/`setSettings(saved)` 后立即 toast 并 resolve；`void syncDropScripts(saved.browserFileDrop, saved.browserFileDrop).then(...)` 后台触发，失败另报 toast。`shared/dropAccess.ts` 的 `syncDropScripts` 仅在 register/unregister 完成后 resolve，`injectOpenTabs` 用 `void ...catch` 放飞；新增 `withTimeout(promise, ms)`，`tabs.query` 限 3000ms，每个 `chrome.scripting.executeScript` 限 2500ms；`Promise.all` 只等有限时间。`background.onInstalled` 先 `reloadExistingOnUpdate()`/`openOnBoot()`，然后 `void reconcileDropScripts(true)`，不再先 await 注入。
- **HTML 资源解析**：`src/app/viewers/htmlResources.ts` `prepareHtmlPreview(source, htmlPath, workspaceHandle)`。DOMParser 解析文档：`link[rel~=stylesheet][href]` 经 `parseHref(htmlPath, href)`（工作区相对/根路径、忽略外部/data/blob）→ `getFileAt(workspace, path)` 读 CSS 文本 → `inlineCss` 递归 @import（深度≤4）并重写 `url()` 内图片/字体为 data URL → replaceWith `<style data-folio-from>`；inline `<style>` 与 style 属性也重写；所有 `src/poster/srcset` 相对路径读取文件并转 data URL；返回 `{html, loaded, missing}`。外部 URL 不动；缺失路径列表供提示。
- **HtmlViewer**：props 增加 `workspaceHandle`（由 ViewerHost 传入）；effect 先对禁用脚本源 `withoutScripts()` 再 `prepareHtmlPreview`；`preparedHtml` state 完成后静态 iframe `srcDoc`、启用脚本 sandbox postMessage 用同一 preparedHtml；提示 `.preview-resource-note` 显示内联/缺失项，缺失 title 列出路径；CSS `.preview-resource-note` 单行省略。
- **测试**：新增 `tests/e2e/html-resources.spec.ts` 创建 `src/resource-test.css`/`resource-test.html`，断言 `.preview-resource-note` “内联 1 项”、iframe `.mark` computed color `rgb(4, 5, 6)`、body background `rgb(1, 2, 3)`；console error 只过滤 Playwright frameLocator 向 script-disabled srcdoc 注入助手被 sandbox 阻止的测试工具日志。
