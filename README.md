# Folio Desk — 浏览器里的本地文件工作台

> **WebExplorer / Folio Desk v0.4.2**。面向 Microsoft Edge 的 Manifest V3 扩展：拖入本机文件夹后，在独占全屏的资源管理器、代码/Markdown/PDF/Notebook 阅读器、数据/配置阅读器、图片/视频查看器与基础 Office 编辑器之间工作；开启设置后，**把文件/文件夹拖到任意普通 http/https 网页即可打开导入副本**；工作区打开时拖入显示**覆盖工作区 / 打开新标签页 / 文件资源管理器**三栏投放区。v0.4.1 的“打开新标签页”对单个文件夹打开**原文件夹** `local` 工作区，对文件/多项目建立**零复制文件索引**（打开时才读取原文件）；并修复升级后旧工作台页面继续跑旧 bundle 导致的“保存仍卡住/拖放不生效”。**v0.4.2** 修复保存设置仍等待旧标签页脚本注入而卡住的问题（保存只等待存储，注入后台限时执行）；HTML 默认阅读模式会内联工作区相对路径 CSS/`@import`/`url()` 字体图片及 `img/audio/video/poster/srcset`。本版还包括 CSV/JSON/YAML 阅读模式、PPTX 图片与自由缩放、图片 Ctrl+滚轮缩放、Explorer 轻量列表（只显示名称/类型）。文件处理在本机浏览器内完成；可选的本机 **Rust Companion** 在需要时提供真实 IPython 内核。

![Folio Desk 全屏文件资源管理器（v0.2.0 截图，功能沿用至 0.4.2）](docs/screenshots/v020-full-explorer.png)

## 立即使用

1. **已经安装旧版本？** 不要直接用旧标签测试。打开 `edge://extensions` → 找到 Folio Desk → 点击**重新加载/刷新**；v0.4.2 的 background 会在 install/update/reload 任何情况下主动 reload 已有工作台标签，页面自身也有 context 失效自动刷新守卫。确认顶栏/底部状态栏显示 **`v0.4.2`**。**0.2.2 至 0.4.2 只更新扩展**，Companion 保持 0.2.1，无需替换正在运行的 exe。如果仍是从 v0.2.0 升级，请先按 [0.2.1 hotfix](docs/08-v0.2.1-hotfix.md) 同时替换 `companion/folio-companion.exe` 与 `kernel_worker.py`（新 exe 约 376 KB，health 显示 `0.2.1`）。旧发布包已删除。**v0.4.0 起改为静态声明 http/https 访问权限**：重新加载扩展时 Edge 会在扩展页显示网站访问范围警告，接受即可；之后不再出现运行时权限确认/卡住。网页拖放接管默认关闭，在“设置 → 安全与交互”开启开关后直接点“保存设置”即可。
2. 全新安装：`edge://extensions` → 开启 **开发人员模式** → **加载解压缩的扩展**，选择：
   - 已构建好的 [`dist/`](dist/)（当前本机工作区已有；若从 GitHub 克隆，先执行 `npm ci && npm run build` 生成）
   - 或解压 [`release/folio-desk-0.4.2.zip`](release/folio-desk-0.4.2.zip)，加载其中的 `folio-desk/`；zip 同时包含可选的 `companion/` 与 README
3. 首次加载会自动打开工作台。以后浏览器启动时也会自动打开（可在“设置 → 启动”中关闭）。工具栏的 Folio Desk 图标也可以随时打开/聚焦工作台。
4. 在欢迎页点击 **打开本机文件夹**，或直接把文件夹拖进页面。选择/授权后进入**全屏资源管理器**：双击文件夹进入、双击文件打开；打开文件后才是带侧栏与标签页的编辑器布局，顶栏“资源管理器”可回到全屏 Explorer。
5. **网页拖放导入（v0.4.2，可选）**：重新加载扩展并接受静态网站访问权限后，到“设置 → 安全与交互”开启“在网页上拖入文件时用 Folio Desk 打开副本（推荐）”，直接点“保存设置”（v0.4.2 保存只写设置并立即返回，不再等待任何标签页脚本注入；随后后台注册 drop-main 并尽力注入已开页面）。之后把文件/文件夹拖到任意普通 http/https 网页并松开：单个文件直接在新标签页打开查看器，单个文件夹打开全屏 Explorer，多个项目也在 Explorer 中；普通网页拖放得到的是 OPFS 副本，原文件不会被修改。**打开文件时**再把文件夹拖入 Folio Desk 窗口，也会显示三栏而非只能覆盖工作区：单个文件夹拖到“打开新标签页”直接用原文件夹（`local`，可编辑）；文件/多项目建立零复制文件索引，打开时才读取原文件。见 [v0.4.2 更新说明](docs/19-v0.4.2-nonblocking-save-html-resources.md)。
6. 不熟悉时先点击 **进入示例工作区**：16 个内置文件（含 PDF 报告与 Notebook）存放在 OPFS 虚拟磁盘中，不影响本机文件，适合试用所有查看/编辑功能。v1 示例升级到 v2 时只补充新文件，不覆盖已有示例修改。
7. Notebook 运行代码（可选）：解压后双击运行 `companion/folio-companion.exe`，保持窗口开启。需要本机 Python 含 `jupyter_client`/`ipykernel`；细节见 [Companion README](companion/README.md)。

**环境**：Edge 120+（本机在 Edge 159 上验收），Windows 10/11。

## 能做什么

| 模块 | 已实现 | 备注 |
|---|---|---|
| 文件资源管理器 | **打开文件夹默认独占全屏 Explorer**：后退/前进/上一级/面包屑、搜索、排序（名称/类型）、详细信息/大图标、Ctrl/Shift 多选、F2/Delete/Ctrl+A/Enter、工具栏与右键菜单、多选批量删除；**v0.4.0 列表只显示名称和类型（由扩展名推断），不预先 getFile() 读取每个文件**，只有真正双击打开时才访问/渲染内容 | 新建/重命名/副本/复制/剪切/粘贴/下载/删除；不预读文件以减轻大目录打开负担；仍无虚拟滚动、回收站与拖拽内部移动 |
| 网页拖放导入 | v0.4.0：静态 http/https `host_permissions`，无运行时权限弹窗；设置中开启并保存后，在任意普通 http/https 顶层网页拖入文件/文件夹即由 Folio Desk 接管，打开新标签页中的 OPFS 导入副本；单文件直接查看，文件夹/多项目进入全屏 Explorer；按住 Shift/Alt 可临时交给网页默认 | **副本**，不改原文件；唯一 UUID 目录、校验路径/重复/大小，500 文件/300 MB/2000 目录/32 层上限；仅 http/https 顶层页面，不含新标签页、`edge://`、PDF 阅读器、`file://`、iframe；推荐开启但默认关闭；副本为临时工作区，不进入最近列表/上次工作区 |
| 插件内 Explorer 拖放区（v0.4.1） | **只要打开了工作区（包括打开文件后的编辑器布局）**拖入就显示三栏：**覆盖工作区**（文件夹替换当前工作区，未保存先确认）、**打开新标签页**（单个文件夹 → 新标签页打开**原文件夹** `local` 工作区，可编辑；单个文件/多项目 → 建立**零复制文件索引** `kind='index'`，只在打开时读取原文件）、**文件资源管理器**（复制到 Explorer 当前文件夹，跟随 `/docs`） | 覆盖区仅接受文件夹；新标签页文件夹会请求 Edge 读写权限（原生“保存更改”提示），拒绝则不出新标签；文件/多项目在索引工作区中不复制字节，保存时按需请求写权限写回原文件；索引顶层新建/删除只存在当前内存索引；复制到当前文件夹同名自动 `name - 副本`，不覆盖，并防止文件夹复制到自身/子目录 |
| 文本/代码 | CodeMirror 6，按语言动态加载语法高亮、括号/引号自动闭合、自动补全、自动缩进、多光标、搜索、撤销/重做 | JS/TS/JSX/TSX、HTML、CSS、JSON、Markdown、Python、XML、C/C++、Java、Rust、SQL、YAML、Shell、PowerShell、TOML 等；其余为纯文本 |
| 数据 / 配置 | **v0.4.0 阅读模式**：CSV/TSV 只读表格预览（引号、转义、字段内换行；前 500 行 × 80 列）；JSON 格式化与对象/数组摘要；YAML/TOML/INI/XML/Plist/配置源码只读预览；工具栏“源码”切回 CodeMirror 编辑 | 默认阅读（data kind）；CSV/TSV/JSON/JSONC/JSON5/NDJSON/YAML/YML/TOML/INI/CFG/CONF/PROPERTIES/ENV/XML/XSD/XSL/PLIST；文本上限 8 MB；解析失败显示错误与只读原文 |
| Markdown | **Rust → WebAssembly** 引擎 `pulldown-cmark` + `ammonia` 消毒，任务列表、表格、脚注、删除线；**LaTeX 数学公式**支持 `$...$`、`$$...$$`、`\(...\)`、`\[...\]`，兼容 `$\alpha $` 内侧带空格写法；对行内 `align/gather/...` 自动换 aligned/gathered、对裸 `\mathop \bigcup` 自动包裹成 `\mathop{\bigcup}`、补齐导出缺失的结尾括号；**跨空行的 `$$ ... $$` 块会先折叠内部空白行**再识别；所有修复仅在解析失败/需要规范化时启用；浏览器端按需加载本地 KaTeX（含字体/CSS/HTML+MathML），只读 Markdown 与 Notebook Markdown 单元共用；相对链接与相对图片在应用内打开 | 原始 HTML 默认关闭；开启后仍走白名单消毒；代码块/行内代码中的公式不渲染；KaTeX 是数学子集而非完整 LaTeX，禁用 trust 命令（如 `\href`）；无法修复的语法错误仍显示红色原文/tooltip；无公式时不加载 KaTeX 资源；代码块高亮按需加载 |
| HTML | 阅读 / 编辑切换；静态预览 `sandbox=""`；开启设置后使用 MV3 **sandbox 页面**执行脚本，独立 opaque origin、无扩展权限；**v0.4.2 预览会把工作区相对路径的 CSS（含 `@import`、`url()` 字体/图片）、`img/audio/video/poster/srcset` 内联为 style/data URL**，提示内联/缺失数量 | 不是完整 HTTP 服务器：外部网络资源仍按浏览器规则加载；相对路径只在当前工作区解析，索引工作区仅含被拖入文件；脚本默认禁用，允许后才在 sandbox 中运行 |
| 图片 / SVG | 缩放、适应、1:1、旋转、透明网格、尺寸/大小；**Ctrl/Meta + 滚轮按 1.12 倍缩放图片（非 passive 监听，避免浏览器页面缩放抢事件）**；按钮标注快捷键；SVG 可切换图像/源码 | 支持 PNG/APNG/JPG/JPEG/JFIF/JPE/PJP/GIF/WebP/BMP/ICO/AVIF；浏览器无法解码的格式会提示 |
| 视频 / 音频 | 原生 `<video>` / `<audio>`，播放/暂停/进度/音量，失败时给出编解码提示 | 能力取决于 Edge 内置编解码器；本机测试的 MP4/H.264 可正常播放 |
| PDF | **pdf.js 本地阅读器**：每行 **1 / 2 / 3 页**切换、缩放/适应页宽、旋转、输入页码跳转；仅渲染近视口页面，离屏卸载 canvas | 画布阅读，无文本选择/搜索/批注/书签；字体/CMap/wasm 随扩展本地打包 |
| Notebook | `.ipynb` 阅读：Rust 渲染 Markdown、代码高亮、已有输出（stream/text/plain/PNG/JPEG/SVG/HTML sandbox）；可切 JSON 源码编辑保存 | 运行输出不回写 .ipynb；HTML 输出脚本禁用 |
| IPython 内核（可选） | 安全 Rust Companion 提供本地 API；打开 Notebook 自动请求启动真实 ipykernel，支持单单元/全部运行、关闭内核；运行时不插入/移除顶部提示条（布局稳定），左侧 gutter 默认显示每单元耗时（ms/s） | 需手动运行 `companion/folio-companion.exe`；依赖本机 Python Jupyter 包；仅 loopback，非自动系统服务；耗时是本次运行墙钟时间，不写回 ipynb |
| DOCX | `docx-preview` 只读预览；基础编辑 = `mammoth` → contenteditable → `docx` 重建，保存前二次确认；保留粗体/斜体/下划线 | **会简化复杂格式**；不保证图片/页眉页脚/精确排版 |
| XLSX | ExcelJS 读取/写回，单元格值与公式文本编辑、多工作表切换、扩大可视行列、↑/↓ 在行间移动焦点、Enter 向右 | 图表/条件格式/宏等不保证保留；不计算公式；显示上限 200 行 × 40 列 |
| PPTX | **v0.4.0**：JSZip + OOXML 解析，重建纯色背景、文本框和从幻灯片关系读取的图片（PNG/JPEG/GIF/WebP/BMP/ICO/AVIF/SVG）；默认页宽 100%，缩放 25–400% 滑块/按钮/适应宽度/Ctrl+滚轮；编辑文字片段写回 `<a:t>`，原包图片/关系不动 | EMF/WMF/TIFF 等显示占位；图表、动画、SmartArt、母版主题效果仍不完整渲染；不是高保真幻灯片编辑器；演示文件第 4 页为图片示例 |
| 设置 | 启动、外观、主题/强调色、编辑器、渲染与媒体、**Notebook 内核（自动启动/Companion 端口）**、安全与交互（删除确认、**网页拖放接管**） | **草稿式修改**：取消/Esc 不保存；只有“保存设置”写入 `chrome.storage.local`；不会写工作区文件 |
| 标签页 | 顶部文件标签支持**鼠标中键关闭**；关闭脏文件标签弹出保存并关闭/不保存/取消；脏工作区关闭整个浏览器标签页时由 `beforeunload` 触发浏览器原生离开确认 | 浏览器原生 beforeunload 文案不可自定义；取消后页面/标签保留。扩展本身不依赖固定端口服务；Companion 是显式可选、只监听 loopback 的小文件 |

### 右键文件菜单

打开、新建文件/文件夹、粘贴/移动到此文件夹（目录）、重命名、创建副本、复制到内部剪贴板、剪切、复制相对路径、下载副本、刷新、**永久删除**。  
删除不进 Windows 回收站，确认框会明确提示；请在重要目录先备份。

## 重要限制（请先读）

这些来自浏览器安全模型或本版本的实现取舍，详见 [测试与注意事项](docs/03-testing-and-pitfalls.md)：

1. **不能自动拿到真实绝对路径**，因此当前版本不能把文件交给 PotPlayer、LibreOffice 或 ffmpeg 命令行。自动调用 PotPlayer/ffmpeg 转码列为后续可选的 Native Messaging 伴随程序 / ffmpeg.wasm，默认不安装、不启用。当前用 Edge 原生音视频与纯浏览器 Office 库，MP4/H.264 实测可播放。
2. **文件夹权限必须由你授予**。`onStartup` 能自动打开标签页，但浏览器若要求重新授权，必须手动点击；无法静默绕过。拖入文件夹时 Edge 可能弹出“保存更改/取消”权限气泡，选择“保存更改”才可编辑。
3. **Office 是基础编辑**，不是 Word/Excel/PowerPoint 的完整替代品。DOCX 保存是重建，复杂格式会丢失；XLSX/PPTX 保存也可能丢失部分特性。保存前建议用工具栏“下载副本”备份原件。
4. **HTML 阅读模式不是完整 Web 服务器**：相对资源不保证加载；脚本只有在设置中明确允许后才会在隔离 sandbox 中执行。
5. **文件系统删除不可撤销**；当前没有回收站、版本历史或同步。
6. **PPTX 预览是近似的文本/图片/纯色背景重建**：常见图片从幻灯片 rels 读取并显示，EMF/WMF/TIFF 只显示占位；图表、动画、SmartArt 和精确母版主题仍不完整。缩放通过顶部/底部缩放工具或 Ctrl+滚轮，仅作用于预览，不修改文件。
7. **Office 编辑草稿仅在页面内存**，关闭/崩溃浏览器会丢失；关闭脏文件标签会询问保存/丢弃/取消，关闭整个浏览器标签页由浏览器原生 beforeunload 确认（不能自定义文案）；请及时保存。
8. 未做标签内终端/命令执行，仅在路线图中预研；不会直接执行任意本机命令。
9. **Notebook 的 IPython 内核需要手动运行 Companion**（`companion/folio-companion.exe`），它不安装系统服务、不自动开机；它监听 `127.0.0.1:17321` 供本扩展调用。**点击运行会执行真实 Python 代码**，请只运行可信 Notebook。内核工作目录默认 companion 目录，可在 `config.json` 修改；运行输出不写回 `.ipynb`；关闭 Notebook 标签不自动停内核（用“关闭内核”或退出 Companion）。
10. **PDF 只读**：无文本选择/搜索/批注/书签；超大 PDF 的占位尺寸异步加载。全屏 Explorer 没有虚拟列表、回收站或内部拖拽移动，超大目录较慢。
11. **Office 高保真迁移未完成**：本版仍为基础编辑；只做了 DOCX 下划线保留、XLSX 上下键导航等改进，完整浏览器 Office 或安全 Rust Office 后端是后续工作。
12. **网页拖放接管为静态网站权限 + 可关闭的脚本切换**：v0.4.0 把 `http://*/*`、`https://*/*` 静态写入 `host_permissions`，Edge 会在安装/重新加载扩展时显示网站访问范围警告；不再在保存设置时弹运行时权限框。`browserFileDrop` 仍默认关闭（推荐需要时开启）；只有开启并保存后才注册动态 content script；关闭会注销脚本但静态 host 权限随扩展保留（可在 `edge://extensions` 站点访问中手动限制）。**普通网页上的拖放只能得到 OPFS 副本**（跨来源不能传 FileSystemHandle），不会写回原文件；要直接编辑原文件夹用插件内的“打开文件夹”/“覆盖工作区”/“打开新标签页（单个文件夹）”。全局拖放只对 http/https 顶层网页生效（不含浏览器标签栏/新标签页/内部页面/PDF 阅读器/`file://`/iframe）；每次上限 500 文件 / 300 MB / 2000 文件夹 / 32 层；副本不进入最近列表、刷新/关闭后不自动恢复。
13. **数据/配置阅读模式是只读预览**：CSV/TSV 只展示前 500 行 × 80 列，超出不载入 DOM；JSON 只对严格 JSON 格式化（JSONC/JSON5 等按原文只读）；所有 data 文件默认“阅读”，要修改请切“源码”并 Ctrl+S；仍受文本 8 MB 上限。
14. **Explorer 轻量列表不提供排序大小/修改日期**，因为不预读文件元数据；想看大小/时间请打开文件或在系统资源管理器查看。目录枚举本身仍一次性加载，超大目录还没有虚拟滚动。

## 开发

```powershell
cd D:\Answer\Programming\folio-desk
npm ci
npm run build          # tsc --noEmit + vite build -> dist/
npm test               # Vitest 单元测试
npm run test:e2e       # Playwright + Edge，加载 dist/，独立临时配置
npm run package        # build + 打包 release/folio-desk-0.4.2.zip（含 companion 0.2.1 运行时 + README）+ sha256
```

WASM 引擎已随仓库提供（`src/generated/md-engine/`），普通构建无需 Rust。要修改引擎：

```powershell
npm run build:wasm     # cargo test + wasm32 构建 + wasm-bindgen 0.2.131
```

需要 Rust 工具链、`wasm32-unknown-unknown` target 和 `wasm-bindgen` CLI 0.2.131。本机构建时使用了工程内隔离工具链（未改动原 `D:\RustEnv`），详见 [网络与工具链排障](docs/05-network-and-toolchain.md)。

Companion（可选 IPython 内核桥）是独立的 Rust crate，源码见 `companion/src/main.rs`、`companion/kernel_worker.py`、`companion/config.json`；运行时只需要 `companion/folio-companion.exe` + `config.json` + `kernel_worker.py` 三个文件在一起。重新构建/配置/API/安全说明见 [companion/README.md](companion/README.md)。它不在普通 `npm run build` 中编译，预编译 exe 已随仓库/发布 zip 提供（约 368 KB）。

### 目录结构（实际）

```
folio-desk/                         ← GitHub 仓库根目录 (WebExplorer)
├─ app.html / sandbox-html.html    扩展页面 / HTML 脚本沙箱页面
├─ drop-receiver.html              网页拖放的扩展来源接收页（OPFS 副本导入 → app.html）
├─ public/
│  ├─ manifest.json                MV3 清单（storage+scripting、127.0.0.1 + 静态 http/https host、固定 key；无运行时权限弹窗）
│  ├─ drop-main.js                 可选的 http/https 拖放 content script（动态注册，默认不注入）
│  ├─ icons/  demo/               图标与内置示例（含 docx/xlsx/pptx、PDF、Notebook、PNG/SVG/MP4）
│  ├─ pdf/                         pdf.js 所需 CMap / 标准字体 / wasm，本地加载
│  └─ vendor/mammoth.browser.min.js  官方 mammoth 浏览器 bundle，按需加载
├─ src/
│  ├─ background.ts                onStartup/onInstalled 自动打开；action 图标
│  ├─ shared/                      settings、dropAccess（动态脚本注册）、dropImport（OPFS 副本/共享 writer 与交接）
│  ├─ generated/md-engine/         Rust→WASM 的 JS 胶水、wasm、d.ts
│  └─ app/
│     ├─ App.tsx main.tsx app.css  应用壳、工作区/标签状态、CRUD、拖放、菜单
│     ├─ types.ts                  标签、OfficeDraft、对话框类型
│     ├─ lib/                      路径/链接解析、类型识别、语言懒加载、Markdown WASM 包装、代码块高亮、dataPreview(CSV)、xlsx 纯函数、Companion 客户端
│     ├─ workspace/                fs.ts 文件系统原语、recent.ts IndexedDB 句柄、demo.ts OPFS 示例、dropHandles.ts 句柄递归/复制、indexWorkspace.ts 文件索引虚拟根
│     ├─ settings/SettingsDialog.tsx
│     ├─ components/               Explorer、ExplorerView(全屏)、Modal、ContextMenu、Toasts、Dialogs、WorkspaceStart 等
│     ├─ office/                   xlsxOps(ExcelJS)、docxOps(mammoth/docx)、pptxOps(JSZip/OOXML)
│     └─ viewers/                  ViewerHost、TextViewer、DataViewer、MarkdownViewer、HtmlViewer + htmlResources(CSS/图片内联)、ImageViewer、MediaViewer、PdfViewer、NotebookViewer、Office 查看器
├─ companion/                      可选安全 Rust Companion（exe、config.json、kernel_worker.py、README、源码）
├─ src/drop-receiver/main.ts       接收页：校验、写入 OPFS、清理失败目录、交接到 App
├─ wasm/md-engine/                 Rust crate：pulldown-cmark + ammonia，`#![forbid(unsafe_code)]`，8 个单测
├─ tests/unit/                     Vitest（8 文件 63 tests）
├─ tests/e2e/                      Playwright（Edge 扩展 13 个 E2E 场景，含 Notebook 真实 ipykernel、网页拖放导入、Explorer 三区域拖放、数据阅读、未保存关闭）
├─ scripts/                        build-wasm、run-tool、make-icons、make_demo、package
├─ docs/                           需求、架构、注意事项、开发日志、网络排障、测试报告、截图、第三方说明
└─ release/                       打包 zip + sha256（加入 git，可直接下载）
```

### 架构要点

- **扩展本体无固定端口服务**：全部在 `chrome-extension://<id>/app.html` 内执行；Service Worker 仅几百字节，负责启动时 `tabs.create` / 点击图标聚焦，并在扩展更新时尝试刷新旧工作台标签。唯一可选的本地端口是用户手动运行的 Companion（127.0.0.1:17321，仅用于 IPython 内核）。
- **文件句柄**：`showDirectoryPicker({mode:'readwrite'})` 或 `DataTransferItem.getAsFileSystemHandle()`；句柄存 IndexedDB，重启后仅在 `queryPermission() === 'granted'` 时自动恢复，否则要求用户点击。
- **Rust 边界**：Markdown 解析/消毒使用安全 Rust → WASM；可选 Companion 的 HTTP 边界、配置校验、进程桥使用安全 Rust 编译为本机 exe（`#![forbid(unsafe_code)]`，std + serde）。IPython 本体仍是 Python（由 jupyter_client 启动 ipykernel）；浏览器 UI/文件系统、CodeMirror、PDF.js、Office 库为浏览器原生 JS/TS，由 TypeScript 薄桥接。
- **按需加载**：React.lazy 查看器；CodeMirror 与每种语言包按文件扩展名动态 import；Markdown WASM 首次打开 md 才加载；highlight.js 仅在存在 fenced code 时加载；docx-preview、mammoth、ExcelJS、JSZip 各自分块。切换标签卸载活动查看器，Office 草稿是可序列化内存数据，不依赖组件存活。
- **HTML 安全**：静态预览剥离 `<script>` + sandbox 无脚本权限；开启脚本后用 `sandbox-html.html`（Manifest V3 sandbox page，独立 opaque origin，无扩展 API）。Markdown 原始 HTML 经 ammonia 清洗；Notebook 的 HTML 输出只在 `sandbox=""` iframe 中呈现。
- **网页拖放**：manifest 静态声明 `host_permissions: http://127.0.0.1/*, http://*/*, https://*/*`；没有可选权限/运行时权限请求。设置仍默认 `browserFileDrop=false`，开启并保存后才动态注册 `drop-main.js`；无需任何权限弹窗（有头实测保存 73ms）。drop 时同步打开 `drop-receiver.html`，跨来源只传 `File`（不传句柄），接收页写入唯一 UUID 的 OPFS 副本再交给 `app.html?dropImport=`；普通网页拖放不写回原文件、不进入最近/上次工作区；关闭设置注销脚本（静态 host 权限保留）。浏览器内部页面、`file://`、PDF 阅读器和 iframe 不在范围。
- **插件内三区域拖放（v0.4.1 零复制）**：只要存在工作区（包括打开文件后的编辑器布局），drag 即显示 `[data-drop-zone]` 覆盖层。覆盖工作区=原文件夹 `local`；打开新标签页=单个文件夹走 `requestWorkspacePermission` + 最近记录 + `chrome.tabs.create(app.html?openWorkspace=id)` 在**新标签直接打开原文件夹（可修改）**，单个文件/多项目走 `saveIndexWorkspace`（IndexedDB 仅存 handles）→ `app.html?indexWorkspace=id` → `IndexDirectoryHandle` 虚拟根 `kind='index'`，**不复制字节、只在打开时读取**；文件资源管理器=显式复制到当前目录（同名 `uniqueCopyName` 自动副本、不覆盖、防自复制）。Explorer `currentDir` 通过 `onDirectoryChange` 同步。
- **Explorer 轻量列表**：`ExplorerView` 的加载 effect 只做 `listDirectory`，不对每个文件 `getFile()`；表格只显示名称/类型（类型由扩展名推断），不提供修改日期/大小列与排序；打开文件后才读内容/大小。
- **数据阅读器**：`DataViewer` 懒加载；CSV/TSV 表格（`parseDelimitedPreview` 处理引号/转义/换行；前 500 行×80 列）；JSON 格式化；YAML/TOML/XML 等只读原样；切换“源码”走 TextViewer。PPTX 图片通过 slide rels 读为 data URL；预览缩放 25–400%；ImageViewer 用非 passive wheel 监听处理 Ctrl/Meta 缩放。
- **PDF/Notebook 按需**：PdfViewer/pdf.js/worker 只在打开 PDF 时加载，canvas 只在近视口页存在；NotebookViewer 只在打开 ipynb 时加载；IPython 内核只在 Companion 运行且打开 Notebook/运行单元时启动，可一键关闭。

## 验证结果

- **Rust**：`cargo test` **8 passed**（渲染、GFM 表格/任务列表、原始 HTML 过滤/消毒、`javascript:` 链接、硬换行、代码语言 class；v0.2.3 新增数学占位符/代码隔离测试）。
- **Vitest**：8 个测试文件，**63 passed**（dataPreview 3 tests；fileKinds 20 tests 覆盖 data/csv/json/yaml；原 tex/mathRepair/dropImport/settings/xlsx/path）。
- **Playwright E2E**：**14 个场景全部通过**（v0.4.2 最终复跑约 1.4 分钟，Edge 159，独立临时配置，详见 [测试报告](docs/06-test-report.md) §6–§18）：**新增 HTML 相对 CSS 内联**（demo 中新建 CSS/HTML → 阅读预览 computed style 生效、提示“内联 1 项”）；数据阅读（JSON 格式化、CSV 表格、YAML 只读源码）、打开文件时三栏仍出现、newTab 单文件为“文件索引”（`kind='index'`、topbar 文件索引、内容按需读取）、Explorer 两列轻量列表+类型排序、生产静态 host 下网页拖放（文件夹+文件，必须开启并保存）、PPTX 第 4 页图片解码+按钮/滚轮缩放、图片 Ctrl+滚轮（适应→112%）、脏文件标签/浏览器 beforeunload 双保护；原有 Markdown/设置/Office/启动/Notebook/PDF 回归通过。控制台警告探针：打开带代码块的 Markdown 后 warning/error=`[]`。

- **v0.4.2 非阻塞保存**：`saveSettingsFromDialog` 只等待 `chrome.storage.local.set`，随后立即关闭对话框并 toast；`syncDropScripts` 注册/注入改为后台执行，`tabs.query` 限时 3s、每个 `executeScript` 限时 2.5s。这修复了 v0.4.1 在存在睡眠/无响应标签页时保存仍卡住的问题。控台探针和 14 项 E2E 中 `browser-drop`/`app-drop-zones` 等均通过。
- **有头可见 Edge 实测**（headed Playwright 真实鼠标/键盘/滚轮 + 截图）：`docs/screenshots/v040-settings.png`（设置页）、`v040-web-folder-drop.png`（普通网页拖文件夹新标签导入）、`v040-json-reader.png`、`v040-csv-reader.png`、`v040-pptx-image-zoom.png`（第 4 页图片 + Ctrl 滚轮 110%）、`v040-image-zoom.png`（图片 Ctrl 滚轮 112%）、`v040-three-zones.png`（打开文件时三栏）。实测保存设置 73ms，无任何权限弹窗。
- **CUA 桌面真人操作**：在独立可见 Edge 中原生权限弹窗点击“保存更改”（UIA Invoke）→ 新标签页成为拖入文件夹的 `local` 工作区（topbar“本机”、原文件夹名）→ 双击 `原始文件.txt`，在 CodeMirror 输入 `CUA-REAL-WRITE-CHECK` 并按 Ctrl+S → 从磁盘读到两行内容已写回。证明“打开新标签页（文件夹）”是原文件夹直接可改，不是副本。另保留的 v0.2/v0.3 桌面实测记录见测试报告；测试窗口均为独立临时 profile。
- **按需加载/内存抽样**：欢迎页仅加载外壳（JSHeap ~3.3 MB）；进入示例树 ~4.2 MB；打开 Markdown 后 ~4.9 MB，且只新增 MarkdownViewer chunk 与 WASM；打开 XLSX 后才加载 `exceljs.min-*.js` 等 chunk，堆 ~8.2 MB；关闭 XLSX 标签并强制 GC 后 ~6.9 MB，DOM 中 `.xlsx-grid` 数量为 0。已加载的 ES module 缓存不会自动卸载，但远低于“同时启用所有引擎”的量级。详见测试报告。
- 完整截图、逐项验收、未完成项和已知缺陷见 [测试报告](docs/06-test-report.md)。

> v0.4.2 的非阻塞保存与 HTML 本地资源内联见 [v0.4.2 更新说明](docs/19-v0.4.2-nonblocking-save-html-resources.md)；v0.4.1 的旧 bundle 误用修复、自动刷新与零复制文件索引见 [v0.4.1 更新说明](docs/18-v0.4.1-stale-page-index-workspace.md)；v0.4.0 的静态网页权限、原文件夹直接编辑、数据阅读、PPT/图片/Explorer 改进见 [v0.4.0 更新说明](docs/17-v0.4.0-drop-static-permissions-readers.md)；v0.3.1 的设置授权修复与 Explorer 三区域拖放见 [v0.3.1 更新说明](docs/16-v0.3.1-drop-settings-and-zones.md)；v0.3.0 的网页拖放导入见 [v0.3.0 更新说明](docs/15-v0.3.0-browser-drop-import.md)；v0.2.7 的裸 `\mathop \bigcup` 运算符修复见 [v0.2.7 更新说明](docs/14-v0.2.7-mathop-operator.md)；v0.2.6 的跨空行 `$$...$$` 块公式修复见 [v0.2.6 更新说明](docs/13-v0.2.6-display-math-blank-lines.md)；v0.2.5 的 KaTeX 失败公式自动修复见 [v0.2.5 更新说明](docs/12-v0.2.5-math-repair.md)；v0.2.4 修复带空格的 `$ ... $` 见 [v0.2.4 更新说明](docs/11-v0.2.4-math-padding.md)；v0.2.3 的 Markdown LaTeX 公式渲染见 [v0.2.3 更新说明](docs/10-v0.2.3-math.md)；v0.2.2 的 Notebook 运行稳定性与耗时显示见 [v0.2.2 更新说明](docs/09-v0.2.2-notebook-timing.md)；中文 Windows 内核连接 hotfix 见 [v0.2.1 修复说明](docs/08-v0.2.1-hotfix.md)。v0.2.0 的完整功能/边界见 [v0.2.0 发布说明](docs/07-v0.2.0-release-notes.md)。

## 文档索引

- [需求规格](docs/01-requirements.md)
- [架构设计](docs/02-architecture.md)
- [测试计划、风险与使用注意事项](docs/03-testing-and-pitfalls.md)
- [开发日志（含代码结构变更）](docs/04-development-log.md)
- [网络与工具链排障记录](docs/05-network-and-toolchain.md)
- [测试报告](docs/06-test-report.md)
- [第三方组件说明](docs/THIRD-PARTY.md)
- [v0.2.0 发布说明](docs/07-v0.2.0-release-notes.md)
- [v0.2.1 中文内核编码 hotfix](docs/08-v0.2.1-hotfix.md)
- [v0.2.2 Notebook 不抖动 + 耗时显示](docs/09-v0.2.2-notebook-timing.md)
- [v0.2.3 Markdown LaTeX 公式渲染](docs/10-v0.2.3-math.md)
- [v0.2.4 带空格的 $ ... $ 公式修复](docs/11-v0.2.4-math-padding.md)
- [v0.2.5 KaTeX 部分错误公式自动修复](docs/12-v0.2.5-math-repair.md)
- [v0.2.6 跨空行 `$$ ... $$` 块公式修复](docs/13-v0.2.6-display-math-blank-lines.md)
- [v0.2.7 裸 `\mathop \bigcup` 运算符修复](docs/14-v0.2.7-mathop-operator.md)
- [v0.3.0 网页拖放导入（OPFS 副本）](docs/15-v0.3.0-browser-drop-import.md)
- [v0.3.1 设置授权不卡住 + Explorer 三区域拖放](docs/16-v0.3.1-drop-settings-and-zones.md)
- [v0.4.0 静态网页授权 + 原文件夹直接编辑 + 数据阅读 + PPT/图片/Explorer 改进](docs/17-v0.4.0-drop-static-permissions-readers.md)
- [v0.4.1 旧 bundle 误用修复 + 新标签零复制文件索引](docs/18-v0.4.1-stale-page-index-workspace.md)
- [v0.4.2 保存不等待注入 + HTML 本地 CSS/图片内联](docs/19-v0.4.2-nonblocking-save-html-resources.md)
- [Companion 使用与 API 文档](companion/README.md)

## 仓库

- GitHub：<https://github.com/Doge-Popcat/WebExplorer>
- 本地：`D:\Answer\Programming\folio-desk`
- 远端 `origin`：`git@github.com:Doge-Popcat/WebExplorer.git`（SSH，branch `main`）
*** End Patch
