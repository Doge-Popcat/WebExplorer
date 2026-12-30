# 第三方组件说明

Folio Desk 是本地运行的浏览器扩展。它不加载远程 CDN 脚本；构建时将下列库打进扩展包或静态资源。各库保留其原许可证，版本号取自本地 `node_modules` / `package-lock.json`。

| 组件 | 版本 | 许可证 | 用途 |
|---|---|---|---|
| React / React DOM | 19.3.1 | MIT | UI 壳 |
| Vite | 7.3.8 | MIT | 构建与代码分块 |
| TypeScript | 5.9.3 | Apache-2.0 | 类型检查 |
| CodeMirror（`@codemirror/*`） | 6.x（view 6.44.5、state 6.7.6、language 6.13.1 等） | MIT | 文本/代码编辑器、语言包 |
| `@lezer/highlight` | 1.x | MIT | CodeMirror 语法标签 |
| `lucide-react` | 0.468.0 | ISC | 界面图标 |
| `pulldown-cmark`（Rust） | 0.13.x | MIT | Markdown 解析（以 WASM 编译） |
| `ammonia`（Rust） | 4.2.8 | MIT / Apache-2.0 双许可 | HTML 白名单消毒 |
| `wasm-bindgen` | 0.2.131 | MIT / Apache-2.0 | Rust ↔ WebAssembly 绑定（仅构建/胶水） |
| `docx-preview` | 0.3.7 | Apache-2.0 | DOCX 阅读渲染 |
| `mammoth` | 1.13.1（官方 `mammoth.browser.min.js` bundle 随包） | BSD-2-Clause | DOCX → 基础 HTML（编辑入口） |
| `docx` | 9.22.0 | MIT | 基础编辑结果重建为 DOCX |
| `exceljs` | 4.4.0 | MIT | XLSX 读取/写回 |
| `jszip` | 3.10.2 | MIT（或 GPL-3.0-or-later，本项目按 MIT 使用） | ZIP/OOXML 与发布包 |
| `highlight.js` | 11.13.0 | BSD-3-Clause | Markdown 代码块按需高亮 |
| `pdfjs-dist`（PDF.js） | 6.5.438 | Apache-2.0 | 本地 PDF 阅读/渲染；worker 与 CMap、标准字体、wasm 资源随扩展打包（`public/pdf/` 保留原 LICENSE） |
| `katex` | 0.19.5 | MIT | Markdown / Notebook 公式排版；JS、CSS 与字体本地打包，仅在含数学占位符时按需加载 |
| `serde` / `serde_json`（Rust Companion） | 1.0.230 / 1.0.157 | MIT / Apache-2.0 | Companion 读取 `config.json`、HTTP JSON 编解码（Cargo.lock 锁定传递依赖） |
| Playwright / `@playwright/test` | 1.66.1 | Apache-2.0 | 自动化 E2E 测试（不随扩展发布到用户浏览器权限中） |
| Vitest | 4.1.12 | MIT | 单元测试（开发依赖） |

示例视频 `public/demo/files/assets/花朵示例.mp4` 来自 MDN Interactive Examples 的 CC0 视频 `flower.mp4`，用于演示浏览器原生视频播放；示例 Markdown/图片/Office/PDF 报告/Notebook 文件由本仓库 `scripts/make_demo.py` 生成，或由脚本/内容原创。Pillow（Pillow License / HPND）与 python-docx、python-pptx、openpyxl 仅用于生成示例资产，不随扩展运行。可选 Companion 运行依赖用户本机 Python 的 `jupyter_client` / `ipykernel`（BSD 等开源许可，未随扩展打包；Companion 本身只是调用它）。

完整传递依赖许可证见各包的 `node_modules/<name>/package.json` / LICENSE；`package-lock.json` 锁定解析版本。
