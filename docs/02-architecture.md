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

## 2. 为什么是“扩展自己的页面”，而不是 content script？

- 只有扩展页面能同时使用 File System Access API、`chrome.storage`、WASM、动态模块、IndexedDB 句柄存储，并且拥有独立 CSP。
- content script 无法直接访问 Chrome 扩展 API 的全部能力，且注入到用户网页中会遇到 CSP、样式冲突、内存驻留问题。
- 所有功能集中在一个受控页面里，便于按标签卸载资源和统一测试。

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
