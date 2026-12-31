# Folio Desk 测试报告（v0.1.0 基线 + v0.2.0 增补 + v0.2.1 hotfix + v0.2.2 Notebook polish + v0.2.3 math + v0.2.4 math padding + v0.2.5 math repair + v0.2.6 display math blank lines + v0.2.7 mathop operator）

> 测试日期：2026-12-30（Asia/Shanghai）  
> 被测构建：`dist/`（Vite 7.3.8 生产构建）  
> 浏览器：Microsoft Edge 159.0.4402.78（Chromium）  
> 原生产物：`release/folio-desk-0.1.0.zip`

> **v0.2.0 更新（2026-12-30 晚）**：§1–§5 保留 v0.1.0 基线记录；本次新增 §6，为当前最终状态（版本 0.2.0，Vitest 34、Rust 7、E2E 8、Companion API 与 PDF 懒渲染验证）。发布包已改为 `release/folio-desk-0.2.0.zip`（旧 0.1.0 包已删除）。请以 §6 和 `07-v0.2.0-release-notes.md` 为准。

> **v0.2.1 更新（2026-12-30 晚第二版）**：修复中文 Windows 上 Companion 的 UTF-8 管道错误（`stream did not contain valid UTF-8`）。当前发布包为 `release/folio-desk-0.2.1.zip`；当前状态请看 §7 与 [08-v0.2.1-hotfix.md](08-v0.2.1-hotfix.md)。§6 的 0.2.0 记录保留为历史基线（其中 E2E 的 ASCII 输出没有覆盖中文编码，是遗漏点）。

> **v0.2.2 更新（2026-12-30）**：Notebook 运行代码时不再出现/消失顶部提示条造成布局抖动，左侧 gutter 默认显示每单元耗时。扩展版本 0.2.2，Companion 仍为 0.2.1。当前最终状态见 §8 与 [09-v0.2.2-notebook-timing.md](09-v0.2.2-notebook-timing.md)；发布包改为 `release/folio-desk-0.2.2.zip`。

> **v0.2.3 更新（2026-12-30）**：Markdown/Notebook Markdown 单元支持 LaTeX 数学公式（`$...$`、`$$...$$`、`\(...\)`、`\[...\]`），Rust 引擎启用 pulldown-cmark math，浏览器按需加载 KaTeX 0.19.5。当前最终状态见 §9 与 [10-v0.2.3-math.md](10-v0.2.3-math.md)；发布包为 `release/folio-desk-0.2.3.zip`。

> **v0.2.4 更新（2026-12-30）**：修复部分公式未渲染——pulldown-cmark 不接受开 `$` 后/闭 `$` 前有空白，截图中的 `($\alpha $为实数)` 因此漏识别。现在对不位于代码区域的成对 `$ ... $` 做内侧空白规范化（保守判定像数学，不动货币/文本；display `$$...$$` 保持）。扩展版本 0.2.4，Companion 仍 0.2.1；当前最终状态见 §10 与 [11-v0.2.4-math-padding.md](11-v0.2.4-math-padding.md)。

> **v0.2.5 更新（2026-12-30）**：修复“有些公式渲染错误”——KaTeX 对行内 display-only 环境（如 `\begin{align}`）和导出缺失结尾括号的公式报错后显示红色原文。现在仅当原公式失败时自动重试 inline 环境安全化（align→aligned 等）、补齐尾随括号，再退 display mode；正常公式路径不变。扩展版本 0.2.5，Companion 仍 0.2.1。当前最终状态见 §11 与 [12-v0.2.5-math-repair.md](12-v0.2.5-math-repair.md)。

> **v0.2.6 更新（2026-12-30）**：修复跨空行 `$$...$$` 块公式不渲染——pulldown-cmark 的数学识别在段落内，`$$` 后或公式中间有空行会结束段落，导致黑色原文与 `$$` 直接显示。现在 `normalizeDisplayMathBlocks` 在非代码区折叠 `$$` 内部的纯空白行；带空行的 display 积分块与 `aligned` 嵌套 `equation` 例子通过测试/修复。扩展 0.2.6，Companion 仍 0.2.1；最终状态见 §12 与 [13-v0.2.6-display-math-blank-lines.md](13-v0.2.6-display-math-blank-lines.md)。

> **v0.2.7 更新（2026-12-30）**：用户提供原始公式 `$...\mathop \bigcup ...\Omega $`。v0.2.4 已能处理尾部空格，但 KaTeX 0.19.5 不接受 \mathop 的裸运算符参数（`Got function '\bigcup' with no arguments as argument to '\mathop'`）。现在 fallback 候选会把 \mathop 后单个裸 token 包裹为 `\mathop{\bigcup}`。扩展 0.2.7，Companion 仍 0.2.1；最终状态见 §13 与 [14-v0.2.7-mathop-operator.md](14-v0.2.7-mathop-operator.md)。

## 1. 自动测试结果

| 层级 | 命令 | 结果 |
|---|---|---|
| Rust 单元测试（`folio-md-engine`） | `npm run build:wasm`（内部 `cargo test`） | **7 passed, 0 failed**；另 doc-test 0 |
| TypeScript | `npm run build` 中 `tsc --noEmit` | 通过 |
| Vitest | `npm test` | **4 文件 / 31 tests passed** |
| Playwright E2E | `npm run test:e2e` | **5 passed**，运行耗时 33.6s，1 worker，Edge 159，独立临时 profile |
| 生产构建 | `npm run build` | 通过；dist 约 5.5 MB（含 Office 引擎和示例）；WASM 约 1.10 MB |

Vitest 覆盖：工作区相对路径规范化（阻止 `..` 逃逸）、Markdown 相对链接解析（中文/空格 URL 编码、外部协议、锚点）、Windows 名称校验、副本命名、文件类型路由/语言 key、设置归一化/不修改输入草稿、XLSX 行列编号（含 AA/ZZZ）、公式/数字/字符串解析、ExcelJS 值显示。

Rust 单测覆盖：基本 Markdown、表格/任务列表/外链、Rust 原始 HTML 过滤、ammonia 消毒（script/onerror/onclick 不保留）、`javascript:` 链接清除、硬换行开关、代码块 `language-*` class 保留。

### 1.1 Playwright E2E 场景（全部通过）

1. **demo workspace: welcome, Markdown, links, Rust highlighting and code editing**
   - 欢迎页渲染；进入内置 14 文件示例。
   - 展开目录树、打开 `docs/guide.md`；点击“Markdown 功能展示”相对链接打开 `docs/markdown-lab.md`。
   - Markdown 中两个围栏代码块被 Rust 渲染并由 highlight.js 高亮，恶意 `<script>` 不存在；相对 SVG 图片加载（naturalWidth > 0）。
   - 打开 `src/hello.js`，CodeMirror 出现语法着色 span；追加注释，dirty 标记出现；Ctrl+S 后消失；关闭并重新打开，内容仍在磁盘上。
   - Markdown 阅读→编辑→追加段落→Ctrl+S→阅读，修改可见。
2. **settings are draft-only until saved; HTML preview switches sandbox safely**
   - HTML 默认阅读：iframe `sandbox=""`，脚本未执行（点击按钮无反应）。
   - 设置中改“深色”后点取消：DOM 主题、`chrome.storage.local` 均不变；重开设置仍为系统主题。
   - 改深色 + 开启“HTML 预览允许脚本”并保存：主题立即变化、storage 有值。
   - 阅读模式切换为 sandbox 页面 iframe；文档内脚本真正运行（状态从“脚本尚未运行”变为“脚本运行成功：你点了 1 次。”），sandbox 含 `allow-scripts`。
3. **file operations: rename an open dirty file, create, duplicate, delete, and dirty-close prompt**
   - 新建 Markdown 文件→切编辑→输入（脏）→右键重命名为中文名→已打开标签页的路径/句柄更新→Ctrl+S 保存→关闭再开内容仍在。
   - 右键目录新建文件夹；根目录新建 HTML；创建副本（`- 副本`）；永久删除二次确认后消失。
   - 脏标签关闭：取消保留标签；再次关闭选择“不保存”后标签消失。
   - 内部剪贴板：剪切文件→移动至文件夹→根目录源消失、目标文件夹内可见、打开标签路径更新。
4. **image and video viewers plus Office round-trips**
   - PNG 图片加载（1280×800）、放大/适应按钮；SVG 显示。
   - MP4 视频 metadata 加载（videoWidth>0, duration>1s），`play()` 后 currentTime 前进、无 error。
   - XLSX：阅读只读；编辑 B2 12000→13000 保存；关闭/重新打开仍为 13000，公式 `=SUM(B2:D2)` 保留；切换“说明”工作表后 A1 为“Folio Desk 预算工作簿”。
   - DOCX：docx-preview 阅读；切换基础编辑，替换为包含标题/粗体/斜体/列表的 HTML；保存出现覆盖警告确认；确认后写回；切回阅读显示新内容。
   - PPTX：3 张缩略图、近似画布文本；编辑第一个文本片段为“自动化保存标题”，保存、关闭、重开仍显示新标题。
   - 清单检查：`permissions` 仅为 `["storage"]`，无 `host_permissions`。
5. **browser startup opens the workbench automatically and restores the last demo workspace**
   - 首次启动由扩展自动打开页面（`autoOpened=true`），进入示例。
   - 关闭浏览器；用同一隔离 profile 重启：`onStartup` 再次自动打开页面，无需点击即恢复示例目录树，`lastWorkspace={kind:'demo'}`，控制台无异常。

> 测试说明：在静态 HTML（无脚本 sandbox）中用 Playwright `frameLocator` 点击内部元素时，Playwright 会向该 frame 注入辅助脚本，浏览器因此打印 “Blocked script execution in 'about:srcdoc'”。这是测试工具注入被安全 sandbox 拦截的日志，不是应用脚本错误；该场景断言中仅排除了这一条已知测试工具日志（应用自身的 script 已被 `withoutScripts` 剥离）。动态 sandbox 页面场景没有该噪声。

## 2. 桌面实测（CUA 控制可见 Edge 159 窗口）

自动化使用临时 profile；桌面实测使用另一个独立 profile，未读写用户的日常 Edge 配置。测试文件夹为 `.tmp/desktop-test-folder`（由内置示例复制，真实磁盘路径），不是用户的真实文档。

### 2.1 真实本机文件夹操作

- 点击“打开文件夹”→ 系统文件夹选择框（标题“选择此网站可以保存更改的位置”）→ 通过 UIA 填入真实路径并点击“选择文件夹”→ Edge 权限气泡“允许此站点编辑文件?”→ 点击“允许”。
- 结果：左侧出现 `desktop-test-folder` 真实目录树（assets/docs/office/src、`欢迎.md`、`笔记.txt`）；顶部 breadcrumb 与状态栏都显示本机文件夹。
- 鼠标单击 `docs` 展开；再次确认可折叠/展开；点击 `guide.md` 进入 Markdown 渲染页面；点击页内相对链接“Markdown 功能展示”打开 `markdown-lab.md`，Rust 代码高亮正常。
- 对 `笔记.txt` 右键：上下文菜单完整可见（打开、新建文件/文件夹、重命名、创建副本、复制到内部剪贴板、剪切、复制相对路径、下载副本、刷新、删除）。
- 选择“重命名”，输入中文名 `桌面实测-重命名.txt`，窗口 toast “已重命名为…”，目录树立即更新；PowerShell 读取真实目录确认 `笔记.txt` 已改名为 `桌面实测-重命名.txt`。
- 点击打开 `桌面实测-重命名.txt`，CodeMirror 显示内容；键盘输入 `桌面实测：编辑并保存成功。`，出现未保存圆点/保存按钮；按 Ctrl+S 后出现“已保存”toast；PowerShell 读取真实磁盘文件，**新内容确实写入**（162 字节，原 128 字节），终端输出含该新增中文行。
- 点击布局新建文件 `桌面新建.md`→ 在真实目录创建并打开；右键→删除→出现“永久删除文件?”确认框（明确不进 Windows 回收站）→ 点击“永久删除”→ toast、标签页关闭；PowerShell 确认文件已从真实目录删除。
- 打开 `assets/风景插画.png`：图片查看器显示 actual 1280×800，含缩放、适应、1:1、旋转、透明网格控件。
- 打开 `assets/花朵示例.mp4`：浏览器原生播放器显示视频首帧，时长 0:00/0:05；点击播放后进度变 0:01/0:05，暂停/播放状态正常。
- 打开 `office/预算表.xlsx`：ExcelJS 表格在真实本地文件夹中加载，多 sheet 与公式显示正常。

### 2.2 拖拽文件夹验证

CUA 在本会话报告的 `systemInput=false`，不允许跨窗口合成系统级鼠标拖拽；因此实际“从资源管理器按住拖到 Edge”的手势改用 Chrome DevTools Protocol `Input.dispatchDragEvent` 完成：

- 在**可见的 headed Edge 159**（独立 `drag-profile`）中加载扩展工作台；
- 向页面发送 `dragEnter`/`dragOver`/`drop`，`data.files=[真实磁盘路径 desktop-test-folder]`；
- 页面 `DataTransferItem.getAsFileSystemHandle()` 收到 `kind='directory'` 的真实句柄；
- Edge 随后弹出权限气泡“是否将所做更改保存到 desktop-test-folder?”；**通过 CUA 桌面点击“保存更改”**；
- 结果：工作区自动加载，目录树为 `assets/docs/office/src/欢迎.md/桌面实测-重命名.txt`，toast 显示“已打开工作区：desktop-test-folder”；脚本等待窗口检测到成功。

结论：应用的 drop → 句柄 → 授权 → 目录树链路在可见 Edge 中有效。未执行物理鼠标从 Explorer 跨窗口拖拽（受工具系统输入权限限制），建议用户首次使用时按 README 方式实际拖一次确认系统交互。截图：`15-drop-permission-prompt.png`、`16-drag-drop-workspace.png`。

### 2.3 桌面截图（`docs/screenshots/desktop/`）

| 文件 | 内容 |
|---|---|
| 01-local-workspace-opened.png | 真实本机文件夹授权后工作区 |
| 02-local-markdown-guide.png | 真实文件夹 Markdown 渲染 |
| 03-local-markdown-lab-highlight.png | 相对链接跳转后的 Markdown 高亮 |
| 04-local-context-menu.png | 可见 Edge 中的右键菜单 |
| 05-local-rename-dialog.png | 重命名对话框 |
| 06-renamed-on-disk.png | 重命名后的目录树与 toast |
| 07-local-text-editor-dirty.png | 编辑真实 txt，未保存标记 |
| 08-local-text-saved.png | Ctrl+S 保存成功 |
| 09-local-image-viewer.png | 真实 PNG 查看器 |
| 10-local-video-ready.png / 11-local-video-playing.png | 真实 MP4 加载/播放 |
| 12-local-xlsx-open.png | 真实 XLSX 表格编辑器 |
| 13-new-file-in-local-folder.png | 在真实文件夹新建 Markdown |
| 14-permanent-delete-confirm.png | 永久删除确认框 |
| 15-drop-permission-prompt.png | 拖入文件夹后 Edge 的读写权限气泡 |
| 16-drag-drop-workspace.png | 拖入并授权后的工作区 |

（截图由 CUA `Window.getScreenshot` 原始输出复制，1442×1027，包含 Edge 窗口 chrome，未做美化。）

## 3. 按需加载与内存抽样

方法：`context.newCDPSession(page)` → `Performance.enable` / `Performance.getMetrics` 读取 `JSHeapUsedSize`；同时监听页面 `/assets/` 请求。相同 headless Edge 159 环境中，依次操作示例工作区。

| 操作阶段 | JSHeapUsed | DOM Nodes | JSEventListeners | 累计 assets 请求 |
|---|---:|---:|---:|---:|
| 欢迎页（无工作区） | 3.3 MB | 168 | 210 | 5（app 外壳 + CSS + settings） |
| 进入示例工作区目录树 | 4.2 MB | 322 | 268 | 8 |
| 打开 `README.md`（Markdown） | 4.9 MB | 583 | 291 | 10 |
| 打开 `预算表.xlsx`（Office） | 8.2 MB | 2,812 | 852 | 15 |
| 关闭 XLSX 标签后 | 10.5 MB | 5,150 | 1,413 | 15 |
| 关闭 XLSX 标签 + `HeapProfiler.collectGarbage` | 6.9 MB | 2,790 | 692 | 15 |
| 再打开 Markdown | 7.5 MB | 2,997 | 771 | 15 |

证据：
- 打开 Markdown 前没有加载 `MarkdownViewer` chunk/WASM；打开后新增 `MarkdownViewer-*.js` 与 `folio_md_engine_bg-*.wasm`。
- 打开 XLSX 前没有 ExcelJS；打开后新增 `XlsxViewer-*.js`、`xlsxOps-*.js`、`exceljs.min-*.js`（约 937 KB min）等 chunk。
- 关闭 xlsx 标签后 DOM 中 `.xlsx-grid` 数量为 0，当前活动标签回到 Markdown；说明查看器确实卸载，CPU/DOM 不随标签常驻累积。JS 堆在 GC 后比打开 Office 前高约 2 MB，是浏览器 ES module 缓存（ExcelJS chunk）保留，不能由扩展手动卸载；但不会重复加载或再增加 JS 模块实例。
- 全新打开工作台到进入示例仅加载外壳+按需 Markdown 等 chunk；Office 引擎直到打开对应文件才加载。此数据只代表 JS 堆，不等于整个 Edge 进程组的工作集；未做长时间多文件压力测试。

## 4. 未覆盖/未实现（诚实边界）

- **未实现**：自动调用本机 PotPlayer 播放不支持编码、ffmpeg.wasm 转码、LibreOffice 服务；浏览器安全模型禁止直接拿到绝对路径或执行本机程序。已在路线图。MP4/H.264 原生播放和全部浏览器支持的视频显示可用；不支持的 MKV/HEVC 等会显示明确提示。
- **未实现**：完整保真 Office 套件、密码保护 Office、旧 `.doc/.xls/.ppt`；当前只支持 OOXML 基础编辑，不保证复杂格式往返。PPTX 是文本/纯色背景近似预览。
- **未做**：真实重启后本机文件夹自动重连权限提示的自动化（示例工作区重启恢复已测；本机文件夹遇权限过期必须手动点击授权，按设计不会绕过）。可在用户首次重启时确认 Edge 是否保留权限。
- **未做**：超大 Office 文件/数万行 Excel 的压力测试；已有大小保护（文本 8 MB、Office 40 MB）与显示上限（Excel 200×40 可视范围）。
- **未做**：Windows 回收站/撤销删除；当前明确为永久删除。
- **未做**：物理 OS 鼠标跨窗口拖拽（测试工具系统输入关闭），已用 CDP 拖放 + CUA 权限气泡验证应用链路，详见 §2.2。
- **已知限制**：HTML 相对外部资源不完整重写；本地复杂交互网页可能不完美；静态预览直接剥离 `<script>`，保证不执行；开启脚本后通过 MV3 sandbox page 执行。
- **已知限制**：自动保存只针对文本缓冲；Office 需手动保存并确认；关闭/崩溃前只有页面离开提醒，草稿仍在内存。
- **未做**：设置关闭 `autoOpenOnStartup` 后重启不弹窗的独立 E2E（读取设置的 onStartup 路径逻辑简单；默认开启路径已测）；用户可在设置中取消并重启验证。

## 5. 结论

当前 v0.1.0 可作为“本地文件工作台”日常试用版：真实本机目录浏览/编辑/保存/重命名/删除已验证；Markdown/HTML/图片/MP4 与 Office 基础编辑的自动化与可视化路径均通过；没有常驻端口服务；设置取消语义正确；内存占用在低基线且按需加载。需要强调的限制主要是 PotPlayer/ffmpeg 自动调用与 Office 高保真，这些已在 README、使用指南与架构路线图中明确。

## 6. v0.2.0 增补测试记录

### 6.1 自动测试

| 检查 | 结果 |
|---|---|
| `npm run build`（tsc --noEmit + vite build） | 通过；生成 PdfViewer/NotebookViewer 独立 chunk，public/pdf 本地资源 |
| Rust `cargo test`（npm run build:wasm） | 7 passed |
| Vitest | **34 passed / 4 files**（fileKinds 新增 pdf/notebook 路由；settings 新增 Companion 端口校验与 notebookAutoStartKernel） |
| Playwright E2E | **8 passed**（1 worker，最终复跑约 53.1s，Edge 159，独立 profile） |
| Companion 直接 API | health 200、kernel/start 200（首次约 3.3s）、execute 成功 stdout+结果、execute 错误 traceback、stop 后 kernelRunning=false、恶意 Origin 403 |

新增/改动 E2E：

1. 原有 5 个场景全部回归通过（`enterDemo()` 适配为进入全屏 Explorer 后默认双击 README 进入编辑器布局，以保留旧场景的侧栏断言；全屏模式用 `enterDemo(page,false)`）。其中干净标签关闭与脏标签关闭各有一处改用**中键点击**验证：干净标签直接关闭、脏标签先弹“保存/不保存/取消”。
2. `v2-features.spec.ts` — **full-width Explorer**：欢迎进入示例后 `.sidebar` 数量为 0、全屏页存在、表头含修改日期/类型/大小、根 7 项；列头大小排序 aria-sort 升/降；双击 docs 进入后 3 项；搜索 guide 只剩 1 项并可清除；后退/前进/上一级；大图标视图 7 项再切回；Ctrl 多选 2 项 → 状态“已选择 2 个” → 删除按钮显示“(2)”；Ctrl+A 全选 7 项、Esc 清空；F2 打开重命名对话框（README.md 初值）并 Esc 取消；双击 guide.md 进入编辑器（侧栏出现、Markdown 标题“使用指南”）；顶栏“资源管理器”返回全屏；返回编辑标签；中键关闭最后一个干净标签返回全屏 Explorer。
3. `v2-features.spec.ts` — **PDF**：打开示例 `docs/示例报告.pdf`，6 个 `.pdf-page`、默认每行 1 页（CSS grid 列数=1）；等待 900ms 后只有近视口的 1 个 `.pdf-page.is-near`，非近视口 canvas 不存在（仅一个 `.pdf-page canvas`），确认按需渲染；切 2 页 → CSS 列数=2 且第 2 页 canvas 宽>0；切 3 页 → 列数=3 且第 3 页 canvas 渲染；放大 → 缩放读数不是 100%；适应页宽 → 100%；输入 5 跳页 → 第 5 页 canvas 出现；footnote 显示共 6 页。过程中无应用错误。
4. `notebook.spec.ts` — **Notebook + Companion**：未启动 Companion 时打开 `notebooks/演示.ipynb`：Markdown 标题由 Rust 渲染、已有 `stream` 输出“Hello from the saved notebook output!”、已有 `text/plain` 结果“42”可见、内核 pill “内核未连接”、banner 提示 `companion/folio-companion.exe`；测试子进程启动 Rust Companion 并轮询 health 成功后点击“连接内核”→ “IPython 内核空闲”；点击第二个代码单元“运行”→真实 ipykernel 输出 “IPython kernel says hello, Folio Desk!” 与 `[0, 1, 4, 9, 16, 25]`（35s 超时内）；关闭标签回到全屏 Explorer，再打开同一 Notebook → **无需点击自动启动**并显示“IPython 内核空闲”；关闭内核 → “内核未连接”；测试 finally 停止 Companion。仅忽略离线时预期的 `ERR_CONNECTION_REFUSED` 控制台网络日志；其余应用错误断言为空。

### 6.2 Companion 安全与边界验证

- 默认 config 只监听 `127.0.0.1:17321`；直接用 Node `fetch` 发送不匹配 Origin (`https://evil.example`) → HTTP 403 `origin is not allowed`。扩展发起 fetch 时浏览器可能省略 Origin → 服务器允许无 Origin；任何带非白名单 Origin 的网页请求仍 403。
- 请求 `POST /api/kernel/stop` 后 `GET /api/health` 返回 `kernelRunning:false`；测试结束后 `Get-Process folio-companion` 无残留；内核由 worker shutdown 关闭。
- exe 文件 367,616 字节；Rust 源码 `#![forbid(unsafe_code)]`；仅依赖 serde/serde_json（间接 11 个 crate）。
- 未覆盖/限制：不安装服务/开机自启动；若 Python 或 jupyter_client/ipykernel 不在 PATH 对应环境，需改 `config.json` 的 `python`；内核工作目录不能自动设为 Notebook 所在真实文件夹（浏览器不提供绝对路径），默认 companion 目录，可用配置 workdir；关闭 Notebook 标签不会自动关内核（“关闭内核”/退出 Companion 才释放）；Notebook 运行输出不回写 ipynb；HTML 输出脚本在 sandbox 中禁用。

### 6.3 桌面 CUA 验证（2026-12-30 晚，独立 profile 的可见 Edge 159）

使用 Computer Use 对**自己新开的隔离 Edge 窗口**（未触碰用户自己的 Edge 窗口）逐项查看和点击，桌面会话未锁定：

1. 欢迎页顶部品牌下与底部状态栏均可见 `v0.2.0`。
2. 点击“进入示例工作区”→ 出现**全屏资源管理器**（无编辑器侧栏）：根 7 项、列头名称/修改日期/类型/大小、状态栏“7 个项目”。截图：[v020-full-explorer.png](screenshots/v020-full-explorer.png)。
3. 双击 `docs` → 面包屑含 docs、3 项（示例报告.pdf / guide.md / markdown-lab.md）；双击 `示例报告.pdf` → PDF 页显示“第 1 页 / 共 6 页”，默认 1 页/行；点击“3 页”→ 同一屏看到 3 列×2 行、工具栏“每行 3 页”和缩放/旋转/跳页等按钮。截图：[v020-pdf-3-per-row.png](screenshots/v020-pdf-3-per-row.png)。
4. 点顶栏“资源管理器”回到全屏 → 双击 `notebooks` → 双击 `演示.ipynb`：3.8 秒内出现 Notebook 阅读界面并自动启动 Companion；右上状态“IPython 内核空闲 · Companion 0.2.0”，显示已有输出 Hello…/42；点击第二个代码单元的“运行”后实际显示 `IPython kernel says hello, Folio Desk!` 与 `[0, 1, 4, 9, 16, 25]`，单元编号从空变为 `[1]`。截图：[v020-notebook-kernel.png](screenshots/v020-notebook-kernel.png)。
5. 鼠标中键点击 `演示.ipynb` 标签 → 标签关闭并回到剩余的 PDF 标签（PDF 重新显示 1 页/行初始布局）。关闭自己的测试窗口，调用 Companion `/api/kernel/stop` 返回 200 `kernelRunning:false`，随后结束测试 Companion 进程；未留测试 Edge/Companion 进程。

以上是真实可见 UI（Cua 截图展示窗口为 1442×1087 含浏览器 chrome）；没有使用用户已安装旧版的窗口。已知未做：超大 PDF/Notebook 压力测试、Office 高保真迁移、PotPlayer/ffmpeg 自动联动、真实物理拖动文件夹（v0.1.0 的 CDP 拖放+权限气泡流程已记录于 §2）。

## 7. v0.2.1 hotfix 测试记录（2026-12-30 晚第二版）

### 7.1 复现（修复前 0.2.0）

- 在中文 Windows 下 `python -c "import sys; print(sys.stdout.encoding)"` → `gbk`，`sys.flags.utf8_mode=0`。
- 在 17322 端口启动旧 0.2.0 exe（不干扰用户 17321 的实例）：ASCII 代码可执行；发送含中文的 JSON 请求时 worker 返回 `invalid JSON request`；发送 ASCII 源码 `print(chr(0x4f60)+chr(0x597d))` 时，旧 exe 返回 HTTP 500 `读取 worker 输出失败：stream did not contain valid UTF-8`，随后 health `kernelRunning:false`。与用户报错一致。

### 7.2 修复后 API 回归（0.2.1 exe/worker，端口 17322）

| 请求 | 结果 |
|---|---|
| `GET /api/health` | 200，`version:"0.2.1"`，`kernelRunning:false` |
| `POST /api/kernel/start` | 200，约 1.6s（暖缓存），`kernelRunning:true` |
| 中文代码输入：`import os; os.write(1, b"raw kernel stdout noise\n"); print("你好，Folio Desk！中文输出正常 ✅"); "中文结果"` | 200，outputs 包含 stream 中文+emoji、execute_result `'中文结果'`；原始 stdout 噪声未破坏 JSON |
| `x = "中文变量"; print(x)` | 200，stdout `"中文变量\n"` |
| `POST /api/kernel/stop` | 200，`version:"0.2.1"`，`kernelRunning:false` |

### 7.3 完整自动回归（0.2.1）

- Vitest 34 passed（4 files）。
- Playwright E2E **8 passed**（约 51.4s；使用 `FOLIO_TEST_COMPANION_PORT=17322` 与 `.cargo-target/companion/release/folio-companion.exe` 运行，默认 17321 上用户 Companion 保持运行且未受影响）。
- `tests/e2e/notebook.spec.ts` 新增断言：Notebook 状态 pill 含 `Companion 0.2.1`；直接 API 执行含中文/emoji 与原生 stdout 噪声代码；页面上点击运行含中文输出代码的 demo 单元并断言 `中文输入输出正常 ✅`；其余离线阅读/自动启动/停止流程照旧。
- 测试后确认：默认端口 17321 的 Companion health 仍为 `version:"0.2.1"`、`kernelRunning:false`。

### 7.4 版本/升级

- 包与 manifest 0.2.1；Companion exe 376,320 字节；旧 0.2.0 发布包删除；新发布包 `release/folio-desk-0.2.1.zip`（5.41 MB），SHA-256 `ba026a41742068dcc229d5ac151f31e6daa28b1a29c54ceeca193d7059513b23`。
- 修复根因、升级步骤、用户可操作的验证见 [08-v0.2.1-hotfix.md](08-v0.2.1-hotfix.md)。

## 8. v0.2.2 Notebook 运行稳定性与耗时显示（2026-12-30 第三版）

### 8.1 修改点

- `NotebookViewer` 顶部提示条只在持久 `offline` 状态渲染；`starting`/`busy`/`stopping` 只更新固定宽度状态 pill/tooltip，不再插入或移除文档上方的 flex 行。
- `busy` 期间保留“全部运行”和“关闭内核”按钮但禁用，工具栏高度/宽度不再因按钮出现消失而改变；`.kernel-pill` 增加 `min-width:250px; justify-content:center`（窄屏 220px）。
- 新增 `cellDurations` 状态，`executeCell()` 使用 `performance.now()` 包裹 `executeKernelCode`；单条/全部运行都记录，gutter 用 `[n] 412 ms` 同行显示；格式 `ms` / `s` / `m s`；重开、切换文件后重置，不写入 ipynb。
- 示例 Notebook 最后单元加入 `import time; time.sleep(0.35)`，便于看到耗时并让自动化捕获 busy 状态；同时继续使用中文/emoji 输出回归。

### 8.2 自动化结果

- `npm run build`：通过（dist manifest 0.2.2）。
- Vitest：34 passed（4 files）。
- Playwright E2E：**8 passed**（Edge 159，约 52.7s；同样使用 17322 测试 Companion，用户 17321 的 Companion/内核保持运行）。
- `notebook.spec.ts` 新增/保持的断言：
  - 点击运行后状态 pill 进入 `.kernel-busy`，此时 `.notebook-kernel-banner` 数量为 0；
  - `.notebook-scroll` 顶部坐标、最后一个 `.notebook-cell` 顶部坐标、`.notebook-toolbar` 高度在运行前/运行时/完成后三组测量的差值均 ≤0.5px；
  - 运行完成后最后一个单元出现 `.notebook-duration`，文本匹配 `/^(?:\d+(?:\.\d+)? (?:ms|s)|\d+m \d+\.\ds)$/`；
  - 关闭再打开 Notebook 后 `.notebook-duration` 数量为 0（不持久化）；
  - `Companion 0.2.1`、中文输入/输出、原始 stdout 噪声、离线阅读、自动连接等既有断言继续通过。

### 8.3 版本/交付

- 扩展版本 0.2.2；Companion 0.2.1（exe 未变，无需重启）；旧 0.2.1 zip 删除，新发布包 `release/folio-desk-0.2.2.zip`（5.41 MB），SHA-256 `2ee7f3da7c91679dfb4d5d48c595f9b94eb5eb7ceee5d001e312e971eea144f0`。
- 升级与限制见 [09-v0.2.2-notebook-timing.md](09-v0.2.2-notebook-timing.md)；本轮未增加历史耗时统计、性能剖析或取消运行按钮。

## 9. v0.2.3 Markdown LaTeX 公式（2026-12-30 第四版）

### 9.1 自动化结果

| 检查 | 结果 |
|---|---|
| `npm run build:wasm` | Rust **8 passed**（新增 `renders_math_placeholders_and_skips_code`）；重新生成 md-engine WASM/JS |
| Vitest | **39 passed / 5 files**（新增 `tests/unit/tex.test.ts` 5 tests） |
| Playwright E2E | **8 passed**（约 55.3s，Edge 159；仍用 17322 测试 Companion，用户 17321 实例未触碰） |

### 9.2 数学断言明细

- `folio.spec.ts` 打开 `markdown-lab.md` 后：
  - `.markdown-body .math.math-inline.math-rendered` = 3（`$E = mc^2$`、`$\alpha+\beta=\gamma$`、`\(a^2+b^2=c^2\)`）
  - `.markdown-body .math.math-display.math-rendered` = 2（`$$...$$` 与 `\[...\]`）
  - `.markdown-body .katex-display` = 2；`.katex-error` = 0
  - `code` 中的 `$x$` 与 `\(x\)` 保持 code，未被数学渲染替换
  - `.katex-display` 的 computed `display` 为 `block`，说明动态导入的 KaTeX CSS 生效（如果只有 JS 没有样式，断言会失败）
  - 随后原有 Markdown 代码高亮/图片/脚本清洗等断言仍通过
- `notebook.spec.ts`：演示 Notebook 第一个 Markdown 单元中 1 个 inline + 1 个 display 公式变为 `.math-rendered`，`.katex-display`=1，无 `.katex-error`；之后离线阅读、Unicode/emoji 内核回归、耗时/无抖动/自动启动等全部继续通过。
- 构建产物（dist）：`katex-*.js` 262,242 字节、`katex-*.css` 29,900 字节、字体 woff2/woff/ttf 共约 1.07 MB，全部本地资源；`src/app/lib/math.ts` 在无 `.math` 占位符时提前 return，所以普通 Markdown 不加载这些资源（Markdown 打开首个含公式的文件时按需加载）。
- 安全：KaTeX `trust:false`、`throwOnError:false`；Rust 生成的 `.math` span 经 ammonia 清洗；`allow_raw_html` 默认关闭的既有断言通过。

### 9.3 版本/发布

- 扩展版本 0.2.3（package/lock/manifest）；Companion 与 exe 未变，仍 0.2.1；旧 0.2.2 zip 删除；新发布包 `release/folio-desk-0.2.3.zip`（6.33 MB），SHA-256 `08d40b587ec0a920a39ffc3ac0caed59168b8150551badc5ba2d6287157cdc81`。
- 其他限制、升级步骤与安全检查见 [10-v0.2.3-math.md](10-v0.2.3-math.md)。

## 10. v0.2.4 带空格美元公式修复（2026-12-30 第五版）

### 10.1 根因/复现

- 用户截图：`($\alpha $为实数)` 中 `$\alpha $` 未渲染，而其他公式正常渲染。检查 pulldown-cmark 0.13.6 源码确认：`can_open` 要求起始 `$` 下一个字节不是 ASCII whitespace，`can_close` 要求结束 `$` 前一个字节不是 ASCII whitespace。故 `$\alpha$` 正常、`$\alpha $` 与 `$ \alpha $` 不成为 math。
- 该问题在 v0.2.3 的 math E2E 中没有覆盖（示例公式没有内侧空白），属于遗漏。

### 10.2 修复/测试

- `src/app/lib/tex.ts`：把原先单一 scanner 重构为 `transformOutsideCode(source, transform)`；transform 内先 `convertBackslashDelimiters`，再 `trimDollarMathPadding`。
- `trimDollarMathPadding` 仅处理成对单 `$...$`，`$$...$$` 原样放行；跳过代码区/转义 `$`/未配对；内层有首尾空白且 `isMathCandidate(trimmed)` 时去除边缘空白。`isMathCandidate` = 含 LaTeX/运算符等信号（`\ ^ _ { } = < > + - * / |`）或单个拉丁/希腊字母；货币 `$ 5 and $ 10`、`$ USD $` 不变。
- 新增 3 个 `tex.test.ts` 用例：`(\\(\\alpha \\)为实数)` 与 `($\\alpha $为实数)` → `($\\alpha$为实数)`；`$ \alpha + \beta $`/`$ x $` 规范化；`$$ \frac{a}{b} $$` 不变；货币不变；反引号/fenced code 内不变。
- 示例 `markdown-lab.md` 新增带尾部空格的 `($\alpha $ 为实数)`；E2E inline 渲染数从 3 更新为 **4**，display 仍 2。

### 10.3 自动结果

- 扩展 manifest/dist `0.2.4`；Companion 仍 0.2.1。
- Vitest **42 passed / 5 files**（`tex.test.ts` 5 → 8）。
- Rust md-engine 8 passed（本轮未改 Rust）。
- Playwright E2E **8 passed**（约 54.1s，Edge 159；17322 测试 Companion，不触碰默认 17321）。`folio.spec.ts` 的 4 inline/2 display/无 katex-error/代码内不渲染/KaTeX CSS computed block 断言全过；Notebook 与其余回归全过。

### 10.4 版本/交付

- 旧 0.2.3 zip 删除；新发布包 `release/folio-desk-0.2.4.zip`（6.33 MB），SHA-256 `a802cdf2bb9dbaf7d5995baa6bc6506aa86894716f84053bc620ebe4263dae03`。完整原因/升级步骤/边界见 [11-v0.2.4-math-padding.md](11-v0.2.4-math-padding.md)。

## 11. v0.2.5 KaTeX 错误公式自动修复（2026-12-30 第六版）

### 11.1 原因

- 用户第二组截图红色原文由 KaTeX `throwOnError:false` 的局部错误回退产生（KaTeX 0.19.5 不再稳定输出 `.katex-error` 类，所以旧 E2E 的 `katex-error`=0 不足）。
- 典型 1：`\begin{align}` 写在 inline `$...$` → `KaTeX parse error: {align} can be used only in display mode.`；参数方程中的 `k=\frac{...}` 后续部分仍可渲染为黑字，造成“部分红、部分正常”的截图。
- 典型 2：导出的公式末尾少 `}` → `Expected '}', got 'EOF'`，整个未闭合组显示红色原文。

### 11.2 实现/测试

- 新增 `src/app/lib/mathRepair.ts`：`mathRenderAttempts(latex, displayMode)` 候选依次为原始 → inline 环境映射（align/align*→aligned、gather/gather*→gathered、alignat/alignat*→alignedat、split/flalign/eqnarray/multline 对应 aligned/gathered、equation/displaymath 解包）→ 末尾补未闭合 `{` 的 `}` → 两者组合 → inline 再尝试 displayMode=true。
- `math.ts` 改为先以 `throwOnError:true` 逐候选渲染；成功则加 `math-repaired` / `math-display-fallback`，失败才用 `throwOnError:false` 红色原文并加 `math-error` + console.warn。正常有效公式第一候选直接成功，不受影响。`trust:false` 等安全选项不变。
- CSS：`.math-inline.math-display-fallback` 以块级居中/横向滚动显示。
- 新增 `tests/unit/mathRepair.test.ts` **6 tests**：原公式不动、inline align→aligned 且仍 inline、gather/alignat/equation 映射、缺尾括号（截图公式）补全后可渲染、转义括号不误计、未知命令不可修复。Vitest 合计 **48 passed / 6 files**。
- `markdown-lab.md` 增加行内 align 参数方程；E2E `.math.math-inline.math-rendered` **5**、`.math-repaired` **1**、`.math-error` **0**、无红色 `#cc0000` span、无 `katex-error`；display 2；代码隔离和其余回归通过。
- Playwright E2E 8 passed（约 54.0s，使用 17322 测试 Companion，默认 17321 保持运行）；Rust 8 passed（本轮未改）。

### 11.3 版本/交付

- 扩展 manifest/dist **0.2.5**；Companion 0.2.1 未变；旧 0.2.4 zip 删除；新发布包 `release/folio-desk-0.2.5.zip`（6.33 MB），SHA-256 `46b0d0ed7d81810f9c161f0a5257cf0fcb56f01333d2ad83753a1ccbe019fb45`。完整说明见 [12-v0.2.5-math-repair.md](12-v0.2.5-math-repair.md)。

## 12. v0.2.6 跨空行 `$$...$$` 块公式（2026-12-30 第七版）

### 12.1 根因/复现

- 新截图 2/3 中 `$$` 与 LaTeX 源码以黑色原文显示；并非红色 KaTeX 错误，说明 pulldown-cmark 未把它们识别为 math。
- 用 WASM 引擎直接验证：`$$\ny^T=x^TA\n$$` → `<span class="math math-display">`；加入空行 `$$\n\ny^T=x^TA\n$$` → `<p>$$</p><p>y^T=x^TA<br>$$</p>`。根因是 Markdown 空行结束段落，pulldown-cmark 的 `ENABLE_MATH` 是段落内解析，无法跨段落配对 `$$`。
- 导出稿在 `$$` 后/各行间/结束 `$$` 前有空行；v0.2.3–0.2.5 为避免改 display 格式未修改内部，漏掉该情况。截图 3 还包含 `aligned` 内嵌 `equation`，需在识别为 math 后由 v0.2.5 environment repair 解包。

### 12.2 修复/测试

- `src/app/lib/tex.ts` 新增 `normalizeDisplayMathBlocks(plain)`：在已经跳过 fenced/行内 code 的 plain 段中，配对未转义的 `$$...$$`，仅把内层纯空白行序列折叠为单个 `\n`；保留其余字符；无空行显示块与 inline 公式不变。在 `trimDollarMathPadding(convertBackslashDelimiters(plain))` 之后应用。
- `public/demo/files/docs/markdown-lab.md` 的 display 积分块改为 `$$` 后/公式后有空行；E2E 仍断言 display=2（未修复会降为 1 并使其余原文出现，测试会失败）。
- `tests/unit/tex.test.ts` 新增 2 个用例（共 10）：跨空行 `$$` 折叠、code 内空行与 inline display 不变。
- `tests/unit/mathRepair.test.ts` 新增 1 个用例（共 7）：`aligned` 内嵌 `equation` 能通过尝试列表渲染（验证实际 KaTeX）。
- E2E 断言保持：inline 5（含 inline align 自动修复 `.math-repaired`=1）、display 2（带空行块经规范化）、`.math-error`=0、无 `#cc0000`、无 `.katex-error`、`.katex-display` computed block、代码内不渲染。

### 12.3 结果/交付

- 扩展 manifest/dist **0.2.6**；Companion 仍 0.2.1；旧 0.2.5 zip 删除；新发布包 `release/folio-desk-0.2.6.zip`（6.34 MB），SHA-256 `72c3aa34949f76c10635085254d5a9526010de1e32ebba0d1968c1af8c202afd`。
- Vitest **51 passed / 6 files**；Rust 8 passed（未改 Rust）；Playwright E2E **8 passed**（约 52.6s，Edge 159；17322 测试 Companion，默认 17321 保持运行）。
- 说明与升级步骤见 [13-v0.2.6-display-math-blank-lines.md](13-v0.2.6-display-math-blank-lines.md)。

## 13. v0.2.7 裸 `\mathop` 运算符修复（2026-12-30 第八版）

### 13.1 精确复现（用户原始文本）

```latex
${{A}_{i}}\bigcap {{A}_{j}}=\varnothing, i\ne j ,\underset{i=1}{\overset{n}{\mathop \bigcup }}\,=\Omega $
```

- v0.2.4 的 trim 能消除 `$` 前空格，WASM 探针确认变 `math-inline`；
- KaTeX 0.19.5 对 `\mathop \bigcup` 报错：`Got function '\bigcup' with no arguments as argument to '\mathop'`；
- v0.2.5 的候选未覆盖这一命令形态，因此仍红。

### 13.2 修复/测试

- `mathRepair.ts` 在 `repairEnvironments` 中加入正则，对 `\mathop` 后可选空白、非 `{` 的单个 token（`\命令` 或单字符）包裹为 `\mathop{token}`；已加 braces 的 `\mathop{...}` 不变。只作为非原始候选，正常公式不受影响。
- `mathRepair.test.ts` 增加用户原式测试（共 8）：结果非空、repaired、仍 displayMode=false、包含 `\mathop{\bigcup}`、HTML 无 `#cc0000`。
- `markdown-lab.md` 加入用户原式（保留末尾空格），E2E inline 渲染数 5→**6**，`.math-repaired` 1→**2**（align + mathop），其余断言保持。

### 13.3 自动结果/交付

- 扩展 manifest/dist **0.2.7**；Companion 0.2.1 未改；旧 0.2.6 zip 删除；新发布包 `release/folio-desk-0.2.7.zip`（6.34 MB），SHA-256 `d4ad16214eb4d6b6b90702b85cc3c652eee0a80264c4f2ea1fd60036b7e87164`。
- Vitest **52 passed / 6 files**；Rust 8 passed（未改）；Playwright E2E **8 passed**（约 52.8s，17322 测试 Companion，默认 17321 保持运行）。
- 说明见 [14-v0.2.7-mathop-operator.md](14-v0.2.7-mathop-operator.md)。

## 14. v0.3.0 可选网页拖放导入（2026-12-31，第九版）

### 14.1 范围与如何验收

- 需求：拖拽文件进入普通浏览器窗口时打开新文件/资源管理器，可在设置中切换以替代浏览器默认功能；重点防范查看/修改冲突。
- 实现：设置 `browserFileDrop`（默认关）+ 可选 http/https host 权限 + 动态 content script + `drop-receiver.html` 接收页 + 唯一 UUID 的 OPFS 副本。单文件直接进入查看器；文件夹/多项目进入全屏 Explorer；Shift/Alt 临时绕过。不会写回原文件。
- 详细说明与边界见 [15-v0.3.0-browser-drop-import.md](15-v0.3.0-browser-drop-import.md)、架构见 [02-architecture.md](02-architecture.md) §15。

### 14.2 自动化结果

- Vitest **56 passed / 7 files**（新增 `dropImport.test.ts` 3 tests 与 `settings.test.ts` browserFileDrop 1 test）；Rust **8 passed** 未改。
- Playwright **9 passed（1.0m）**，Edge 159，17322 测试 Companion，默认 17321 保持运行；新增 [browser-drop.spec.ts](../tests/e2e/browser-drop.spec.ts)：
  1. 在独立临时扩展副本中预授予 http/https host（不修改生产 dist；生产安装时仍为可选权限）并开启设置；
  2. 断言动态注册 `folio-browser-drop-main`，且开启前已打开的测试网页被立即注入；
  3. CDP `Input.dispatchDragEvent` 拖入真实 `.md` 文件：原网页 URL/标题未变化；新标签进入 import 副本阅读器（topbar“拖放副本”、侧栏“OPFS 副本”）；读入内容正确；
  4. 编辑副本 + Ctrl+S：阅读模式出现副本内追加标记，toast 显示保存，磁盘原文件内容逐字未变；
  5. 拖入带 `nested/child.md` 的文件夹：进入 Explorer，列表保留嵌套目录和根文件，逐层打开子文件读到内容，原文件夹文件未变；
  6. 关闭设置并保存：`getRegisteredContentScripts()` 不再含该脚本；测试记录无 pageerror/console error。
- 回归：原 8 个 E2E（Markdown/公式、设置草稿、文件 CRUD、Office 往返、启动恢复、Notebook 真内核、全屏 Explorer、PDF 1/2/3 列）全部通过；公式断言保持 inline 6 / display 2 / `.math-repaired` 2 / `.math-error` 0。

### 14.3 发布/交付

- 扩展 manifest/dist **0.3.0**；Companion 仍 0.2.1（未改）；旧 `folio-desk-0.2.7.zip` 及 sha 删除。
- 新发布包 `release/folio-desk-0.3.0.zip`（6.35 MB），SHA-256 `bdfccc71b65f8b236fe4057abf6973a4cbde5975d7ff07f3395f87ce2b196c9b`；zip 内包含 `folio-desk/`（含 `drop-main.js`、`drop-receiver.html`）、`companion/folio-companion.exe`、`kernel_worker.py` 等运行时与 README。
- 已知边界：全局拖放仅副本，不写回原文件；只在 http/https 顶层普通网页生效（不含新标签页/edge://、扩展页、内置 PDF 阅读器、file:///iframe）；副本不进入最近列表/上次工作区，刷新/关闭后不会自动恢复 UI；上限 500 文件/300 MB/2000 目录/32 层。不允许写回原文件是有意的冲突隔离取舍，需要直接编辑原目录时用“打开文件夹”。

### 14.4 关机/后台任务被杀的完整性复查

- `git fsck --full` 无错误；工作树唯一短暂未跟踪项是 Vim `.main.rs.swp`，随后消失，未进 git/zip；没有任何已跟踪文件被损坏。
- v0.2.7 发布包哈希与 `.sha256` 一致（删除前已核对）；52 个原单元测试通过；Companion 0.2.1 health 返回 `ok:true, kernelRunning:true`，用户进程未重启/未杀死；E2E 使用隔离的 17322 实例。

## 15. v0.3.1 设置保存不卡住 + Explorer 三区域拖放（2026-12-31，第十版）

### 15.1 用户反馈与修复

- **保存设置卡住**：v0.3.0 在保存回调中直接 await `chrome.permissions.request`，等待浏览器原生可选权限提示；未点击提示时 Promise pending、设置弹窗 `busy` 永远 true。v0.3.1 把授权改为设置内显式的 **“授权访问网站…”** 按钮；`saveSettingsFromDialog` 仅快速 `hasDropHostAccess()` 检查，未授权立即报错、弹窗恢复可操作且不保存。授权按钮有状态行、等待确认文案、30 秒 `Promise.race` 超时（超时后返回可重试）；取消/关闭且原设置仍关闭时收回试授权。
- **全局拖放**仍推荐并保留为可修改开关（标签加“（推荐）”），默认关闭与副本/权限语义不变。
- **全屏 Explorer 三区域**：拖入文件/文件夹时显示“覆盖工作区 / 打开新标签页 / 文件资源管理器”三栏，按指针坐标高亮执行。覆盖区接受文件夹并复用原 local 工作区流程；新标签页区把 handles 递归读成清单，共享 OPFS 写入后 `chrome.tabs.create` 新标签导入副本；文件资源管理器区复制到 Explorer 当前目录（跟随 `/docs`），同名自动 `name - 副本` 不覆盖，禁止目录自复制，失败清理新顶层项。详见 [16-v0.3.1-drop-settings-and-zones.md](16-v0.3.1-drop-settings-and-zones.md)。

### 15.2 自动化结果

- Vitest **56 passed / 7 files**；Rust 8 passed 未改。
- Playwright **11 passed（1.2m）**，Edge 159，17322 测试 Companion：
  - 新 `app-drop-zones.spec.ts` 用例 1：三区域存在/文案/`is-hover`；单文件投覆盖区被拒绝且工作区不变；文件导入根目录后可从查看器读回内容；同名第二次自动 `- 副本`；Navigator 进入 docs 后 zone 文案 `/docs` 并导入成功；newTab 区单文件打开副本且原标签留在 docs；newTab 区文件夹进入导入 Explorer 并保留 `nested/inside.txt`。
  - 新 `app-drop-zones.spec.ts` 用例 2（生产 manifest 无预授权）：开关开启出现“授权访问网站…”按钮；直接保存 2.6s 内显示“尚未授予…”错误，弹窗仍开且按钮恢复可点；storage settings 中 `browserFileDrop` 未变 true；无动态脚本；取消后 `chrome.permissions.contains` 为 false。
  - 原 `browser-drop.spec.ts` 全局网页拖放（测试副本预授权）与 8 个原场景回归全过。
- 未在无头中验证的项：真实 Edge 原生权限提示点击（无法点击）；已改用标准 `chrome.permissions.request`、30 秒超时与清晰文字，并保留快速保存检查。

### 15.3 交付

- 扩展版本 **0.3.1**（package/lock/manifest）；Companion 0.2.1 未改；旧 0.3.0 zip 及 sha 删除。
- 新发布包 `release/folio-desk-0.3.1.zip`（6.35 MB，6,658,935 bytes），SHA-256 `21bb0811cdfb3bb471ccca980f7f89e8d5543c5833860ea7e7d86bc2a2ceb4d5`；`release/folio-desk-0.3.1.zip.sha256` 一致。

## 16. v0.4.0 静态网页权限 + 原文件夹新标签 + 数据阅读 + PPT/图片/Explorer（2026-12-31，第十一版）

### 16.1 修复/功能

- **保存设置卡住/无确认按钮**：彻底移除 optional host 权限与 `chrome.permissions.request` 路径；manifest 改静态 `host_permissions`（loopback + http/https）。Edge 仅在安装/重新加载时提示网站访问范围。设置默认关闭，开启保存后才注册 `drop-main.js`；关闭注销。有头 Edge 保存设置 73ms，无权限窗口；普通网页拖入文件夹成功导入新标签（不再走浏览器默认）。
- **三区域在打开文件时也显示**：`workspace` 存在即渲染；不再限于全屏 Explorer。单个文件夹拖到“打开新标签页”经原生“保存更改”授权后，新标签打开原文件夹 `local` 工作区（`?openWorkspace=`），不是副本。
- **Explorer 轻量列表**：移除每个文件的 `getFile()` 预取；只显示名称/类型两列，去掉大小/修改日期和对应排序；打开时才读文件。大目录不再被逐文件元数据访问卡住。
- **数据阅读模式**：新增 data kind/DataViewer；CSV/TSV 表格（引号/转义/换行，前 500 行×80 列）、JSON 格式化、YAML/TOML/INI/XML 等只读原文；源码模式编辑保存。
- **PPTX**：默认 100% 页宽（去掉 900px 上限）；缩放 25–400%（按钮/滑块/适应宽度/Ctrl+滚轮）；解析 slide rels 渲染 PNG/JPEG/GIF/WebP/BMP/ICO/AVIF/SVG 图片，EMF/WMF/TIFF 占位；演示 PPTX 增加第 4 页图片示例。
- **图片**：`.image-stage` 非 passive `wheel` 监听实现 Ctrl/Meta+滚轮缩放；扩展 APNG/JFIF/JPE/PJP。
- **未保存关闭**：文件标签三分支已有；新增 browser beforeunload 测试（Playwright dialog 类型 beforeunload，dismiss 后页面仍在）。

### 16.2 自动化结果

- Vitest **63 passed / 8 files**（fileKinds 20、dataPreview 3 等）；Rust 8 passed 未改。
- Playwright **13 passed（约 1.6 分钟）**，Edge 159，17322 测试 Companion：
  `app-drop-zones`2（三区动作 + 编辑器布局三区）、`browser-drop`1（生产静态 host，文件夹/文件拖入）、`data-reader`1（JSON/CSV/YAML）、`folio`5（含图片 Ctrl+wheel、PPT 图片/缩放/4 页）、`notebook`1、`unsaved-close`1、`v2-features`2（两列轻量 Explorer、PDF）。
  说明：`browser-drop` 不再构造测试 manifest；`app-drop-zones` 移除了“无权限保存报错”的旧用例（v0.4.0 无权限弹窗/可选权限）。`数据阅读` E2E 的证据包括 sample.json 的格式化断言、新建 CSV 表格单元与带逗号字段断言、YAML 只读源码断言、源码→保存→阅读切换。

### 16.3 有头/CUA 真人式验证

- **有头可见 Edge**（Playwright headed，真实鼠标/键盘/滚轮，独立临时 profile）：设置保存 73ms 且成功注册；普通网页拖入文件夹后新标签 Explorer 显示 `子目录`/`拖入浏览器.txt`；JSON 摘要“对象 · 5 个键”和格式化；CSV 表格 3 列/中文/带逗号字段；PPT 第 4 页 `.pptx-picture img` naturalWidth=1280，Ctrl+滚轮读 100%→110%、放大按钮让 stage 更宽；图片 Ctrl+滚轮 适应→112%；打开 README 时三栏投放区出现。7 张截图 `docs/screenshots/v040-{settings,web-folder-drop,json-reader,csv-reader,pptx-image-zoom,image-zoom,three-zones}.png`。
- **CUA 桌面操作**：对独立可见 Edge 的目录拖放原生提示用 UIA Invoke “保存更改”；新标签成为 `verify-newtab-original-folder` 的 local 工作区；CUA coordinate 双击 `原始文件.txt`，点击 CodeMirror 输入 `CUA-REAL-WRITE-CHECK`，pressKey End+Ctrl/Enter/typeText，Ctrl+S；PowerShell 读取磁盘原文件确认两行内容包含该标记。证明原文件夹新标签为直接可改，不是副本。测试结束后已关闭独立 Edge，未关闭用户 Edge/Companion。
- 注意：真实 Edge 的目录读写权限原生气泡无法由无头自动化点击（headless 会 pending）；故自动化只覆盖文件新标签副本；目录原文件夹流程由 CUA 真实验证。浏览器整标签关闭的 beforeunload 文案/按钮不可自定义，保留原生对话框。

### 16.4 交付

- 扩展版本 **0.4.0**（package/lock/manifest）；Companion 0.2.1 未改；旧 0.3.1 zip/sha 删除。
- 新发布包 `release/folio-desk-0.4.0.zip`（6.42 MB，6,734,942 bytes），SHA-256 `f5a2ad3a3cd660a21e7185297642800040014b81621961b96f7044802b4faeb2`；`release/folio-desk-0.4.0.zip.sha256` 一致。
- 演示 `产品介绍.pptx` 由 python-pptx 添加第 4 张图片示例（私有测试脚本，未引入运行依赖），旧 3 页内容保留。

## 17. v0.4.1 旧 bundle 误用修复 + 零复制文件索引（2026-12-31，第十二版）

### 17.1 诊断证据

- 用户仍反馈保存设置卡住、普通网页拖放不生效；附 Edge `edge://extensions/errors` 截图（@D:\WorkFiles\error.txt 为 0 字节空文件）。
- 截图堆栈为 `extensions://.../assets/app-CzbrsCN6.js (preventDefault:9:17040)`；v0.4.0 构建入口 `app-CA3G9wSN.js`（v0.4.1 `app-Cidb5fO_.js`）。读取 Edge `Default/Secure Preferences` 的扩展条目：path=`D:\Answer\Programming\folio-desk\dist`、service worker registration `0.4.0`、active/granted permissions 已含静态 http/https。说明扩展本体已更新，但用户仍使用的 Folio 标签页运行旧 v0.3.x bundle，`chrome.runtime` context 已失效，产生 getURL/passive/unescaped HTML 旧错误，旧保存逻辑仍等不存在的 optional permission。
- 旧错误页不会自动消失；需重新构建后重载扩展并自动刷新旧标签。

### 17.2 代码修复/功能

- `background.ts` `onInstalled` 无论 reason 都 reconcile + reload 已存在的 app tabs，无则 openOnBoot；`main.tsx` 每 2s/focus 检查 chrome.runtime.id/getURL 失效 reload；`drop-main.js` 顶部 runtime guard。
- `highlight.ts` 高亮前 flatten children → textContent，消除 highlight.js unescaped HTML 警告；v0.4.0 原生 non-passive wheel 已消除 preventDefault passive 警告。警告探针：markdown-lab 打开后 warnings=[]。
- 零复制：新增 `src/app/workspace/indexWorkspace.ts`（IDB `folio-desk-index-workspaces`；IndexDirectoryHandle 虚拟根）；`WorkspaceState.kind='index'`；newTab 单文件/多项目 → 存 handles → `app.html?indexWorkspace=uuid`；App boot adopt index → autoOpenFile；saveTab 检查/请求原文件 readwrite 权限后写回；toast“已保存到原文件”；pill/eyebrow 标明文件索引/原文件不复制。单个文件夹 newTab 仍原文件夹 local（v0.4.0）。
- 保留显式副本：普通网页全局拖放（OPFS）、文件资源管理器 zone 导入当前目录。
- 版本 0.4.1；旧 0.4.0 zip/sha 删除；新包 6,735,790 bytes。

### 17.3 验证

- Vitest **63 passed / 8 files**；Rust 8 passed 未改。
- Playwright full E2E **13 passed（约 1.8 分钟）**，17322 测试 Companion；app-drop-zones 的 newTab 单文件断言 `.topbar-pill = 文件索引`、`.workspace-eyebrow` 含“原文件不复制”。
- CUA/有头 index 写回：真实拖入 `原文件.txt` 至 newTab → 新标签 topbar 文件索引/侧栏 文件索引·原文件不复制 → 输入 INDEX-WRITE-CHECK + Ctrl+S → Edge 原生“保存更改”提示 → UIA Invoke 允许 → toast 已保存到原文件、dirty=0、磁盘原文件 `indexed original file\nINDEX-WRITE-CHECK`。未创建副本。
- v0.4.0 的 CUA 文件夹原标签写回仍有效；控制台警告探针 warning/error=[]。

### 17.4 交付

- 发布包 `release/folio-desk-0.4.1.zip`（6.42 MB，6,735,790 bytes），SHA-256 `437aac88ec325158471de3a51d06d9236fb04b888ffad7184a675fca5fa272eb`；与随附 `.sha256` 一致。

## 18. v0.4.2 保存不再等待注入 + HTML 本地 CSS/图片内联（2026-12-31，第十三版）

### 18.1 用户反馈与定位

- 用户确认版本已显示 v0.4.1 后仍报：保存设置卡住（浏览器无提示）、HTML 默认连 CSS 都不加载、普通网页拖放仍无法调出插件。
- 剩余阻塞点：`saveSettingsFromDialog` 在 v0.4.1 中仍 await `syncDropScripts(saved.browserFileDrop, saved.browserFileDrop)`，其内部 await `injectIntoOpenTabs()`，再 await `chrome.tabs.query` 和每个 http/https tab 的 `chrome.scripting.executeScript`（`Promise.all`）。简单测试 profile 下 73ms，但睡眠/无响应标签可能让 executeScript 一直 pending。background `onInstalled` 也曾先 await reconcile 再 reload old tabs。
- HTML CSS：静态阅读 iframe 使用 `srcdoc` 原始 HTML，相对 CSS/img URL 相对 `chrome-extension://<id>/` 解析，找不到工作区文件；仅内联 `<style>` 生效。
- 全局拖放不生效：保存设置从未成功，`browserFileDrop` 没写 true，动态 content script 未注册。

### 18.2 修复

- `App.saveSettingsFromDialog`：只 await `saveSettings`（chrome.storage.local.set）；立即 setSettings + toast + close dialog；`void syncDropScripts(...).then(...)` 后台，失败另报 toast。
- `src/shared/dropAccess.ts`：`syncDropScripts` 在 register/unregister 后立即 resolve；`injectOpenTabs` 用 void；`withTimeout`：tabs.query 3000ms、每 tab executeScript 2500ms。`background.onInstalled` 先 reload existing app tabs（无则 openOnBoot），`void reconcileDropScripts(true)` 后台。
- 新 `src/app/viewers/htmlResources.ts` 的 `prepareHtmlPreview(source, htmlPath, workspaceHandle)`：DOMParser；link stylesheet 读工作区 CSS 并替换成 `<style>`；@import 递归≤4 层、url() 字体/背景转 data URL；inline style/style 属性、src/poster/srcset 转 data URL；返回 loaded/missing；外部/数据 URL 不动，缺失丢 link/记录。
- `HtmlViewer` 接 workspaceHandle（ViewerHost 传入）；effect 先 withoutScripts(若禁用) 再 prepare；`preparedHtml` 用于静态 srcDoc 及脚本 sandbox postMessage；`.preview-resource-note` 显示 `本地资源：内联 N 项 · 缺失 M 项`（title 缺失路径）；加载中 viewer-loading。
- 版本 0.4.2；新增 E2E `html-resources.spec.ts`。

### 18.3 验证

- Vitest **63 passed / 8 files**；Rust 8 passed 未改。
- Playwright **14 passed（约 1.4 分钟）**：新增 html-resources 通过（`src/resource-test.css` 相对 link → `.preview-resource-note` 含“内联 1 项”，iframe `.mark` computed color `rgb(4, 5, 6)`、body background `rgb(1, 2, 3)`）；原 13 回归（app-drop-zones、browser-drop、data-reader、folio×5、notebook、unsaved-close、v2-features×2）全部通过。
- Console 警告探针仍 warning/error=[]；HTML E2E 仅过滤 Playwright frameLocator 注入 script-disabled srcdoc 被 sandbox 阻止的测试工具日志。
- 未对用户真实 Edge 直接点击保存（其页面为 v0.4.1 旧实例，需要 reload 加载 v0.4.2）；已通过代码路径分析消除“保存 await 任意标签注入”这一全部阻塞链路。

### 18.4 交付

- 扩展版本 **0.4.2**；Companion 0.2.1 未改；旧 0.4.1 zip/sha 删除。
- 发布包 `release/folio-desk-0.4.2.zip`（6.43 MB，6,737,828 bytes），SHA-256 `d9e5af894b1bcd14646ed9026ace837a898d8987c41bd8318826612f9e022239`；与随附 `.sha256` 一致。
