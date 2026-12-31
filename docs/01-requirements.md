# Folio Desk 需求规格

> 版本：0.1（2026-12-30，开发前基线）  
> 产品名：**Folio Desk** —— 运行在 Edge 标签页里的本地文件工作台。

> **实施状态（2026-12-31 晚，v0.3.1）**：v0.1.0 P0 功能已落地并通过自动/桌面测试；**v0.2.0** 增补独占全屏 Explorer、标签中键关闭、PDF 阅读（每行 1/2/3 页）、Notebook 阅读 + 可选安全 Rust Companion 的 IPython 内核；**v0.2.1** 修复中文 Windows 内核编码问题；**v0.2.2** 消除 Notebook 运行时的顶部提示抖动并默认显示每单元耗时；**v0.2.3–0.2.4** 逐步补齐 Markdown/Notebook Markdown 的 LaTeX 数学公式识别（KaTeX 按需加载）；**v0.2.5** KaTeX 解析失败公式自动修复回退；**v0.2.6** 跨空行 `$$...$$` 块公式修复；**v0.2.7** 裸 `\mathop \bigcup` 运算符包裹修复；**v0.3.0** 增加默认关闭的网页文件拖放接管：把文件/文件夹拖到任意普通 http/https 顶层网页时打开新标签页中的 OPFS 副本（单文件直接查看，文件夹/多项目进入 Explorer），不写回原文件；**v0.3.1** 修复保存设置被原生权限提示卡住（授权改为显式“授权访问网站…”按钮并加超时，保存只做快速权限检查），并给全屏 Explorer 增加“覆盖工作区 / 打开新标签页 / 文件资源管理器”三栏拖放区（同名复制自动另存副本、不覆盖）。详见 [v0.3.1 说明](16-v0.3.1-drop-settings-and-zones.md)、[v0.3.0 说明](15-v0.3.0-browser-drop-import.md)、[v0.2.7 说明](14-v0.2.7-mathop-operator.md)、[v0.2.6 说明](13-v0.2.6-display-math-blank-lines.md)、[v0.2.5 说明](12-v0.2.5-math-repair.md)、[v0.2.4 说明](11-v0.2.4-math-padding.md)、[v0.2.3 说明](10-v0.2.3-math.md)、[v0.2.2 说明](09-v0.2.2-notebook-timing.md)、[v0.2.1 hotfix](08-v0.2.1-hotfix.md)、[v0.2.0 发布说明](07-v0.2.0-release-notes.md) 和 [测试报告](06-test-report.md)。P2 的 PotPlayer/ffmpeg 自动联动、完整 Office 迁移和 P3 终端不在本版本内，仍在 §6 路线图。

> **v0.4.0（2026-12-31 晚）**：网页拖放改为静态 `host_permissions` 并彻底移除运行时权限弹窗/授权按钮（保存约 73ms）；三栏拖放在打开文件后的编辑器布局也显示；单个文件夹拖到“打开新标签页”直接用原文件夹 `local` 工作区（可修改、直接写回磁盘）；Explorer 只列名称/类型且不预读文件；新增 data kind 的 CSV/TSV 表格、JSON 格式化与 YAML/TOML/XML 只读阅读模式；PPTX 默认页宽、25–400% 缩放/Ctrl+滚轮、常见图片渲染；图片 Ctrl+滚轮非 passive 缩放；脏文件标签/浏览器 beforeunload 双保护。详见 [v0.4.0 说明](17-v0.4.0-drop-static-permissions-readers.md)。

> **v0.4.1（2026-12-31 夜）**：升级后旧 app 标签仍在运行旧 bundle（错误页堆栈 `app-CzbrsCN6.js`）会造成“v0.4.0 的保存仍卡住/拖放不生效”的假象；background `onInstalled` 无条件刷新已有 app 标签，main 增加 extension context 失效自动 reload，drop-main 增加 runtime guard，highlight.js 前 flatten 消除 unescaped HTML 警告。newTab 单个文件/多项目改为**零复制文件索引** `kind='index'`（IndexedDB 仅存 handles，虚拟根，按需读取；保存时请求写权限并写回原文件）；单个文件夹仍直接是原文件夹 `local`。详见 [v0.4.1 说明](18-v0.4.1-stale-page-index-workspace.md)。

> **v0.4.2（2026-12-31 夜）**：用户确认 v0.4.1 仍保存卡住、HTML 默认不加载 CSS、全局拖放不生效。剩余阻塞是 `saveSettingsFromDialog` await `syncDropScripts` → await `injectIntoOpenTabs` → 等所有标签 `chrome.scripting.executeScript`；睡眠/无响应标签可让 Promise 长期 pending。改为保存仅等待 `chrome.storage.local.set`，注册/注入 fire-and-forget，query 3s/executeScript 2.5s 限时；background onInstalled 先 reload 再后台 reconcile。HTML 阅读预览新增 `prepareHtmlPreview`：内联工作区相对 CSS（含 @import、url() 字体/图片）与 img/audio/video/poster/srcset 为 style/data URL，显示内联/缺失数量。详见 [v0.4.2 说明](19-v0.4.2-nonblocking-save-html-resources.md)。

## 1. 产品目标

把“文件资源管理器 + 文本/代码编辑器 + Markdown/HTML 预览 + 图片/视频查看 + 基础 Office 编辑”放进一个 Chromium 浏览器扩展页面。所有文件处理都在本机浏览器内完成，不上传、不依赖固定端口的后台 HTTP 服务，不修改浏览器主页。

## 2. 关键约束（来自用户要求与浏览器安全模型）

| 编号 | 要求 | 落实方式 |
|---|---|---|
| C1 | 优先 Edge | Manifest V3 Chromium 扩展，在 Edge 159 上验收 |
| C2 | 拖拽文件夹即可像资源管理器一样浏览 | 扩展自己的 `app.html` 接收文件夹拖放，调用 `DataTransferItem.getAsFileSystemHandle()`；或点击“打开文件夹”调用 `showDirectoryPicker()` |
| C3 | 打开浏览器时自动开启，而不是临时端口服务 | 扩展 Service Worker 监听 `chrome.runtime.onStartup` / `onInstalled`，在设置允许时用 `chrome.tabs.create()` 打开扩展页面；无网络监听端口 |
| C4 | 不一次性加载所有能力 | 路由级动态 `import()`：CodeMirror 语言包、Office 库、Markdown WASM、代码高亮按打开文件类型加载；切换标签销毁重型视图 |
| C5 | 设置取消后不能仍然生效，不能改用户文件 | 设置对话框只编辑内存中的草稿副本，只有“保存设置”才写入 `chrome.storage.local`；设置与工作区文件完全隔离 |
| C6 | 尽量用安全 Rust | Markdown 引擎用 Rust `pulldown-cmark` + `ammonia` 编译到 WebAssembly，crate 使用 `#![forbid(unsafe_code)]`；没有滥用 `unsafe` 的 JS/TS 桥接 |
| C7 | 不弹独立窗口，全部在浏览器内 | 文件浏览/编辑/预览/Office 均为扩展页面内视图；不调用外部程序（PotPlayer/ffmpeg/LibreOffice 原生调用列为后续可选项，见 §6） |

## 3. 功能需求与验收标准

### 3.1 工作区与文件资源管理器（P0）

- **F-01 打开本地文件夹**
  - 将文件夹从资源管理器拖入页面中央投放区或侧栏，页面显示该文件夹为工作区。
  - 点击“打开文件夹”可出现系统目录选择框，授予读写权限。
  - 提供“示例工作区”（OPFS），首次使用/自动化测试无需选择目录即可体验。
- **F-02 目录树**
  - 侧栏显示当前工作区的目录树；单击文件夹展开/折叠；单击文件在新标签页打开。
  - 文件夹优先排序、大小写不敏感；刷新后反映磁盘变化；懒加载子目录。
- **F-03 最近工作区**
  - 把目录句柄保存到 IndexedDB；下次可一键重新连接。授权状态由浏览器决定，若权限为 `prompt` 必须由用户点击授权，不绕过浏览器用户手势要求。
- **F-04 新建/重命名/删除**
  - 右键菜单与工具栏可新建文件、新建文件夹、重命名、创建副本、复制相对路径、下载、删除、刷新、复制/剪切/粘贴（内部剪贴板）。
  - 重命名优先尝试 `FileSystemHandle.move()`，否则用递归复制后删除的兼容实现。
  - 删除前必须明确确认，并告知文件系统 API 不进入 Windows 回收站；删除不可撤销。
- **F-05 打开与保存**
  - 修改后的标签页显示未保存圆点；`Ctrl+S` 写回原文件。
  - 关闭有未保存修改的标签页、切换工作区、关闭页面时提醒，避免静默丢失修改。
- **F-06 多标签**
  - 可同时打开多个文件；活动标签全屏显示，切换时卸载编辑器等重型组件；关闭标签释放 object URL 和编辑器。

### 3.2 查看与编辑（P0）

- **F-10 Markdown**
  - Rust/WASM `pulldown-cmark` 渲染：标题、表格、删除线、任务列表、脚注、代码块、引用、图片、链接。
  - 默认禁用原始 HTML；开启后由 `ammonia` 白名单清洗。禁止 `javascript:` 等危险链接。
  - 阅读/编辑切换；编辑使用 CodeMirror 6。
  - 相对链接的 `.md` 在应用内打开；相对图片从当前工作区读取并显示；外部链接新标签页打开。
  - 可开关代码块高亮；高亮库仅在存在围栏代码块时按需载入。
- **F-11 HTML**
  - 阅读/编辑切换；阅读模式用 `sandbox` iframe 隔离渲染，默认禁止脚本；设置中允许后才授予 `allow-scripts`（不同源，不能访问扩展权限）。
  - 相对资源（CSS/JS/图片）的支持是有限增强，不保证复杂站点式引用全部可用，在 UI 中注明。
- **F-12 纯文本/代码**
  - CodeMirror 6 编辑器，基础语法高亮、行号、括号匹配/自动闭合、自动缩进、搜索、撤销重做；语言包按需加载。
  - 支持常见文本/代码扩展名，未知扩展名做 UTF-8/NUL 字节探测；超大文件只读提示或限制编辑，防止卡死。
- **F-13 图片/矢量图**
  - PNG/JPEG/GIF/WebP/BMP/ICO/AVIF、SVG 通过浏览器原图显示；缩放、适应窗口、1:1、旋转、背景切换、显示尺寸。
  - SVG 可切换“图像/源码”以编辑 XML。
- **F-14 视频/音频**
  - 支持浏览器原生 `<video>`/`<audio>` 解码的格式（Edge 通常支持 MP4/H.264、WebM 等）。
  - 格式/编码不支持时显示明确错误与建议，不静默失败；不在播放时加载 Office/Markdown 等库。
  - ffmpeg.wasm 转码、PotPlayer 联动为后续项（P2，见 §6）。
- **F-15 Office 基础编辑**
  - `.docx`：阅读用 `docx-preview` 保真渲染；编辑用基础富文本模型（`mammoth` → contenteditable → `docx` 重建），保存前明确提示会简化复杂样式/图片/页眉页脚。
  - `.xlsx`：`ExcelJS` 读取，表格单元格编辑、公式文本编辑、多工作表切换、新增行/列；保存回 `.xlsx`；提示复杂图表/样式不保证保留。
  - `.pptx`：解析 OOXML，按幻灯片显示文本框近似版式；支持文本编辑、幻灯片切换、新增空白页（可选）；保存回 `.pptx`；提示图表/动画/主题效果不完整。
  - Office 引擎全部动态加载，文件不出本机，不依赖 Microsoft Office 或 LibreOffice。

### 3.3 设置（P0）

- **F-20 设置对话框**：分类显示并实际影响行为：
  - 启动：浏览器启动时自动打开 Folio Desk、重新连接上次工作区。
  - 外观：主题（跟随系统/浅色/深色）、编辑器字号、标签宽度、自动换行。
  - 编辑器：自动保存、括号自动闭合、高亮活动行、行号。
  - 渲染：Markdown 换行、Markdown 原始 HTML、Markdown 代码高亮、HTML 预览允许脚本、视频自动播放（默认关）。
  - 维护：恢复默认设置、清理最近工作区。
- **F-21 草稿式修改**：打开对话框生成草稿；取消/Esc/点击关闭不保存任何更改；只有“保存设置”原子写入。写入后页面即时应用主题等无需刷新。
- **F-22 设置健壮性**：读取时与默认值合并、类型校验、版本字段；损坏值回退。
- **F-23 可选网页拖放接管（v0.3.0）**：设置“安全与交互”新增 `browserFileDrop`（默认 false）。用户在设置中点“授权访问网站…”并允许 `http://*/*`/`https://*/*` 可选权限后，保存设置会动态注册隔离世界 content script（v0.3.1 起保存不再等待原生权限提示）；把文件/文件夹拖到任意普通 http/https 顶层网页，在新标签页打开 OPFS 副本（单文件直达查看器，文件夹/多项目进入全屏 Explorer），不修改原文件；按住 Shift/Alt 可绕过；关闭时注销脚本并移除可选权限。仅副本，最多 500 文件/300 MB/2000 目录/32 层；不含浏览器内部页面、PDF 阅读器、`file://` 与 iframe。
- **F-24 v0.3.1 设置授权与 Explorer 拖放区**：`browserFileDrop` 开关标为“（推荐）”。授权通过设置里的显式“授权访问网站…”按钮完成（用户手势），保存设置只检查是否已授权并在未授权时立即报错，不等待原生权限提示；授权按钮等待 30 秒超时后可重试，取消设置若未启用则收回误授权。全屏 Explorer 中拖入时显示“覆盖工作区 / 打开新标签页 / 文件资源管理器”三栏；覆盖区只接受文件夹并替换当前工作区（有未保存先确认）；新标签页区把文件/文件夹复制为 OPFS 副本并在新标签页打开；文件资源管理器区将文件/文件夹复制到当前目录，同名自动 `name - 副本` 不覆盖，禁止复制文件夹到自身/子目录。
- **F-25 v0.4.0**：静态 http/https host 权限替代 optional permission（不再弹运行时权限框；开关注册/注销动态脚本）；三栏在任意已打开工作区显示；拖入单个文件夹到“打开新标签页”打开原文件夹 `local` 可写工作区（经原生读写权限确认）；Explorer 只显示名称/类型且不预取文件；data 文件默认阅读；PPTX 图片/缩放；图片 Ctrl+滚轮；关闭未保存文件/浏览器标签确认。

### 3.4 启动与后台（P0）

- **F-30** 浏览器启动时后台 Service Worker 读取设置，`autoOpenOnStartup=true` 时若不存在本扩展工作台标签则打开一个；已有则不重复打开。
- **F-31** 工具栏图标单击打开/聚焦工作台；不依赖 `chrome.runtime.onStartup` 保持长期运行，on-demand 唤醒。
- **F-32** 安装时不声明宽泛的 `<all_urls>`/`file:///*` 主机权限；不申请与功能无关的权限。v0.3.0 的 http/https 网页访问仅作为 `optional_host_permissions`，默认未授予，只有在设置中明确开启网页拖放并保存时才请求。

### 3.5 可维护性与测试（P0）

- **F-40** 纯函数（路径归一化、文件类型识别、设置合并、Office 文本工具）有 Vitest 单测。
- **F-41** Playwright（Edge）至少覆盖：加载扩展、示例工作区、文件 CRUD、编辑器保存、Markdown 渲染、图片显示、设置取消不生效/保存生效、懒加载细节。
- **F-42** 桌面可视化验收：真实打开 Edge，检查布局、右键菜单、拖拽文件夹、文档/图片/视频显示，并留存截图与测试报告。
- **F-43** 文档先行：需求/架构/风险/开发日志；每轮记录完成项、已知限制、代码结构。

## 4. 非功能需求

- **安全**：本地处理；不收集遥测；Markdown 清洗；HTML 预览 sandbox；相对路径规范化阻止 `..` 逃逸工作区；不通过 `innerHTML` 注入未清洗的文件名；扩展页面 CSP 禁止远程脚本。
- **隐私**：文件内容、目录名不上传；没有远程字体/分析库。
- **性能**：初始扩展页仅加载壳、资源管理器与一个路由；CodeMirror 随首个文本文件加载；WASM/Office 不预加载；切换标签销毁活动编辑器；Office 文档保存后不保留多余副本；object URL 及时 revoke。
- **可用性**：鼠标与键盘可达；右键菜单 Esc 关闭；状态栏提示保存；明确显示限制和错误；中文界面。
- **兼容性**：首选 Edge 最新稳定通道；其他 Chromium 浏览器不保证。Firefox/Safari 不作为目标。

## 5. 明确不做（当前版本）

- 不绕过浏览器权限自动静默访问任意本地路径；不常驻本地服务器、不安装原生程序。
- 不集成 Windows 回收站；删除即调用 FileSystem API 的 `removeEntry()`。
- 不宣称与桌面 Office/LibreOffice 完全相同的版式兼容度或无损保存。
- 不提供账户、同步、云存储、在线分享。
- 不做终端/命令执行（P3 仅预留架构边界）。

## 6. 后续路线图

| 优先级 | 功能 | 技术路线 |
|---|---|---|
| P1 | 更强的 Office 编辑 | 评估 Univer/ONLYOFFICE 类方案；保持按需加载 |
| P2 | PotPlayer/本机程序联动 | 可选 Native Messaging 伴随程序或 Downloads API + `potplayer://`；需要额外权限并处理临时文件，默认关闭 |
| P2 | ffmpeg.wasm 兼容转码 | 用户显式点击后按需下载/加载核心，限制文件大小并提示内存 |
| P2 | 文件树拖拽移动、批量选择、搜索 | 复用现有 move/copy 原语与虚拟列表 |
| P3 | 标签内终端/命令面板 | WebContainer/受限沙箱不可直接访问本地目录；优先研究原生伴随程序；不在页面内直接执行任意本机命令 |

## 7. 验收定义

P0 完成需同时满足：构建产物可在 Edge 以“加载解压缩的扩展”安装；自动化测试通过；桌面实测完成关键路径；README 明确安装、使用、权限、已知限制和测试结果；文档与实现一致。
