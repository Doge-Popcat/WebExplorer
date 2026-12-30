# 网络与工具链排障记录

> 原则：先修网络/缓存/环境配置与使用官方直连、官方国内镜像，不因为网络问题就替换成质量较低或功能更弱的库。所有软件包仍为原定主流库与官方发布物。

## 问题清单与解决方式

| # | 现象 | 根因 | 解决方式 | 是否更换库/方案 |
|---|---|---|---|---|
| 1 | `npm install` 报 `EPERM`：无法写 `C:\Users\hsj\AppData\Local\npm-cache\_cacache\tmp\...` | 会话初期的文件沙箱不允许写工作区外的默认 npm 缓存 | 设置 `npm_config_cache=D:\Answer\Programming\folio-desk\.npm-cache`，把缓存/日志放到工程内 | 否 |
| 2 | 官方 npm registry 元数据极慢（单个 `typescript` 元数据约 25s，安装长时间停在依赖解析） | 到 `registry.npmjs.org` 的网络慢 | 设置 `npm_config_registry=https://registry.npmmirror.com`；同一份 `package.json` 的 355 个包 37s 安装完成 | 否，同版本同包 |
| 3 | `rustup target add wasm32-unknown-unknown` 报错并回滚：`cleaning up cached downloads: 系统找不到指定的文件`；全局工具链目录产生 0 字节 `.partial` | 原工具链在 `D:\RustEnv`，会话沙箱禁止写工作区外；同时官方 `static.rust-lang.org` 的组件下载停滞 | 不碰原 Rust 环境：在工程 `.toolchain/` 设置独立 `RUSTUP_HOME`/`CARGO_HOME`；设置 `RUSTUP_DIST_SERVER` 与 `RUSTUP_UPDATE_ROOT` 为 USTC 官方镜像 `https://mirrors.ustc.edu.cn/rust-static`，成功安装 Rust 1.101.0（含 `wasm32-unknown-unknown`） | 否，仍是官方 Rust 工具链 |
| 4 | 自定义 `CARGO_HOME` 后 rustup 提示 `rustup is not installed at ...\.toolchain\cargo` | rustup 要在 `CARGO_HOME/bin` 安装自身代理，但该目录没有完整 rustup 代理 | 构建脚本直接使用工具链目录内的 `cargo.exe`/`rustc.exe` 并 prepend 到 PATH；不依赖 rustup 代理 | 否 |
| 5 | 下载 `wasm-bindgen` 官方 GitHub release 时 `connect timeout (github.com:443)` | GitHub 直连偶发超时 | 重试后 GitHub 恢复；下载官方预编译 `wasm-bindgen 0.2.131`（与本工程 crate 版本一致）。另曾启动 `cargo install wasm-bindgen-cli --locked`，预编译包可用后取消编译 | 否，仍用官方 wasm-bindgen |
| 6 | Rust proc-macro 链接失败：`LNK1104: 无法打开文件 C:\Users\hsj\AppData\Local\Temp\lnk{...}.tmp` | MSVC `link.exe` 无法在默认用户 Temp 创建链接临时文件（环境写入/权限问题） | 将 `TMP`/`TEMP` 指向工程 `.tmp` 后重跑，Rust 测试和 WASM release 构建通过 | 否 |
| 7 | 首次 `git fetch GitHub` 感觉网络慢/不稳 | 与 #5 同一网络时段 | 重连后 `ssh -T git@github.com` 验证成功；`git push -u origin main` 成功（`8503509`） | 否 |

## 当前有效配置（仅作用于构建子进程/本工程）

- `npm_config_cache` → `folio-desk/.npm-cache`
- `npm_config_registry` → `https://registry.npmmirror.com`（若本机直连 npmjs 很好可换回官方）
- `RUSTUP_HOME` → `folio-desk/.toolchain/rustup`
- `CARGO_HOME` → `folio-desk/.toolchain/cargo`
- `CARGO_TARGET_DIR` → `folio-desk/.cargo-target`
- `RUSTUP_DIST_SERVER`/`RUSTUP_UPDATE_ROOT` → `https://mirrors.ustc.edu.cn/rust-static`（本次安装时）
- `TMP`/`TEMP` → `folio-desk/.tmp`
- 工具链可执行文件：`.toolchain/bin/wasm-bindgen.exe`、`.toolchain/rustup/toolchains/stable-x86_64-pc-windows-msvc/bin/{cargo,rustc}.exe`

这些都在 `.gitignore` 中，不会提交到 GitHub，也没有修改用户全局 Rust 工具链或 Edge 配置。

## 后续重试（用户授予完全权限后）

用户解除工具沙箱后重试：

- `fetch('https://registry.npmjs.org/react/latest')` → 200；`npm ping --registry https://registry.npmjs.org` → PONG（881ms）；`https://github.com` 200、`https://api.github.com/repos/Doge-Popcat/WebExplorer` 200；`git ls-remote origin` 正常返回 `main` 的提交。
- 说明此前问题主要是**会话初期沙箱+网络瞬时不稳定+慢源**，不是网络完全不可用，也无需更换高质量库。当前工程内缓存/镜像配置仍保留用于可复现构建；用户若所在网络良好，可改回官方 registry。
- `package-lock.json` 的 `resolved` 字段保留了 `registry.npmmirror.com` 镜像 URL（相同 tarball 路径、integrity 哈希）；`npm ci` 时如网络环境不同，可改回官方 registry 生成；这不影响已构建的 `dist/`。
- 最终工具链：隔离 Rust 1.101.0（rustup 安装，`wasm32-unknown-unknown` 目标）、预编译 `wasm-bindgen 0.2.131`；`npm run build:wasm` 在本机通过 7 个 Rust 单测并产出约 1.10 MB WASM。构建时 `TMP/TEMP` 指向工程 `.tmp` 的规则也已写入 `scripts/run-tool.mjs` 与 `scripts/build-wasm.mjs`。

## v0.2.0 新增依赖/构建

- `pdfjs-dist 6.5.438` 通过官方 npm 正常安装（只新增该依赖，3 个 package）；PDF.js 的 CMap/字体/wasm 从官方 npm 包复制到 `public/pdf/`，未用第三方替代库。
- Companion 使用 crates.io 的 `serde 1.0.230`、`serde_json 1.0.157` 等 11 个 crate，用工程内 Rust 1.101 工具链构建（`CARGO_TARGET_DIR=.cargo-target/companion`），Release exe 约 368 KB。无替换原方案，仍为安全 Rust。
- v0.2.3 通过官方 npm 安装 `katex 0.19.5`（MIT）；Rust md-engine 无新 crate，只启用已有 `pulldown-cmark` 的 `ENABLE_MATH`。重新 `npm run build:wasm` 后生成新的 WASM/JS，并生成 lazy `katex-*.js`/CSS/字体（全部本地打包）。

## 库的选择说明

- 没有因网络问题替换功能性库：React 19、Vite、CodeMirror 6、docx、docx-preview、ExcelJS、JSZip、highlight.js、Lucide、Playwright、vitest 等均为原计划的主流库。
- `mammoth` 使用其**官方浏览器 bundle**（`node_modules/mammoth/mammoth.browser.min.js` 复制到 `public/vendor`）是按需加载与 CSP 兼容的打包方式，不是降级替代。
- Rust Markdown 引擎保持 `pulldown-cmark` + `ammonia` + `wasm-bindgen`，crate 设置 `#![forbid(unsafe_code)]`；`cargo test` 已在本机通过。
- 如果后续某依赖确需替代，会先记录：原库、不能通过网络配置解决的具体证据、候选库的质量对比，再作决策。

## 复现构建环境（PowerShell 当前会话）

```powershell
$tc = "D:\Answer\Programming\folio-desk\.toolchain\rustup\toolchains\stable-x86_64-pc-windows-msvc"
$env:RUSTUP_HOME = "D:\Answer\Programming\folio-desk\.toolchain\rustup"
$env:CARGO_HOME  = "D:\Answer\Programming\folio-desk\.toolchain\cargo"
$env:CARGO_TARGET_DIR = "D:\Answer\Programming\folio-desk\.cargo-target"
$env:TMP = "D:\Answer\Programming\folio-desk\.tmp"
$env:TEMP = $env:TMP
$env:PATH = "D:\Answer\Programming\folio-desk\.toolchain\bin;$tc\bin;$env:PATH"
cd D:\Answer\Programming\folio-desk
npm run build:wasm
npm run build
```
