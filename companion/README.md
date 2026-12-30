# Folio Desk Companion

一个**可选的**本地小工具，只做一件事：让浏览器里的 Folio Desk Notebook 能使用真实的 **IPython 内核**。  
版本：`0.2.1`。不安装服务、不注册系统启动项、不监听公网；关闭程序后不留下常驻进程。0.2.1 修复了中文 Windows 上 IPython JSON 管道的 UTF-8 编码问题（详见父目录 `docs/08-v0.2.1-hotfix.md`）。

## 包含的文件（全部保持在同一目录）

| 文件 | 作用 |
|---|---|
| `folio-companion.exe` | 约 376 KB 的 Rust 程序，仅监听 `127.0.0.1:17321`，提供 `/api/health`、`/api/kernel/start`、`/api/kernel/execute`、`/api/kernel/stop` |
| `config.json` | 唯一的配置文件，字段见下表 |
| `kernel_worker.py` | 由 Companion 启动的 Python 桥接，使用 `jupyter_client` 管理本机 ipykernel；从 stdin 读 JSON 请求、向 stdout 写 JSON 结果 |

`kernel_worker.py` 不需要手动运行；它由 exe 按配置的 `python` 解释器启动，并由 stdin 管道生命周期管理（Companion 退出时管道关闭，worker 自动关闭它拥有的 IPython 内核）。

## 使用

1. 确保本机 Python 已安装 `jupyter_client` 和 `ipykernel`（Folio Desk 开发机上的 `python` 已安装；可用 `python -c "import jupyter_client, ipykernel; print('ok')"` 检查）。
2. 双击或命令行运行 `folio-companion.exe`（例如 PowerShell：`cd Path\To\companion; .\folio-companion.exe`）。
   看到 `Listening on http://127.0.0.1:17321` 后保持窗口开启。
3. Edge 中安装/更新 Folio Desk **0.2.1+**（exe/worker 与扩展要同时更新；0.2.0 存在编码缺陷），在插件“设置 → Notebook 内核”确认端口一致（默认 17321），打开任意 `.ipynb`。
4. 插件检测到 Companion 后会自动调用 `POST /api/kernel/start`；随后点击代码单元旁的“运行”或顶部“全部运行”即可执行。  
   若未运行 Companion，Notebook 仍可离线阅读，并显示“请先运行 companion/folio-companion.exe”的提示。
5. 不需要 Notebook 时，点击页面上的“关闭内核”释放 Python 内核；退出 Companion 窗口/Ctrl+C 会停止整个 Companion 与内核。

可以添加 `--config D:\path\my-config.json` 指定别的配置；`--version` 打印版本；`--help` 打印用法。也可以自行创建快捷方式放到 Windows `shell:startup` 让 Companion 随登录启动；这不是自动安装的，完全由你控制。

## `config.json`

```json
{
  "listen": "127.0.0.1:17321",
  "allowed_origin": "chrome-extension://jchlncoapcmkdcaemjcjdelhenkdgjhl",
  "python": "python",
  "kernel_worker": "kernel_worker.py",
  "workdir": ".",
  "execute_timeout_seconds": 120
}
```

| 字段 | 说明 |
|---|---|
| `listen` | 必须是 `127.0.0.1:端口` 等回环地址，端口与插件设置“Companion 端口”一致；程序拒绝非回环监听 |
| `allowed_origin` | 默认固定为 Folio Desk 扩展 ID（manifest 固定 `key` 决定，安装路径变化不变）；只有该 Origin 的网页请求可通过 Origin 检查 |
| `python` | Python 解释器命令或绝对路径；如果 Python 不在 PATH，请写成 `"D:\\python3.10\\python.exe"` 这类路径（JSON 中反斜杠要双写） |
| `kernel_worker` | worker 脚本路径；相对路径相对 `config.json` 所在目录 |
| `workdir` | IPython 内核的工作目录；`"."` 表示 companion 目录，也可设成你的数据分析项目目录；相对路径相对 config 所在目录 |
| `execute_timeout_seconds` | 单次代码单元等待上限（秒，1–3600），默认 120；超时不会自动杀掉内核，但本次请求会报错，内核仍在运行 |

修改端口后记得同时修改扩展设置中的“Companion 端口”并保存；改 `python`/`workdir` 无需改扩展。

## 安全设计

- Rust 源码在 `src/main.rs`，使用 `#![forbid(unsafe_code)]`；只使用标准库 + `serde`/`serde_json`，Release 可执行文件约 376 KB。启动 worker 时强制 `-X utf8` 并设置 UTF-8 环境；读取协议行时按字节读取、宽容解码并跳过非 JSON 噪声；worker 用 ASCII 安全 JSON 写出，并将 ipykernel 的 stdout 重定向到空设备，解决中文 Windows 默认 GBK 管道导致的 `stream did not contain valid UTF-8`。
- 只绑定回环地址，`resolve_paths` 会拒绝非 loopback 地址；没有远程 API、没有 shell 参数拼接：`Command::new(python).arg("-u").arg(worker)` 通过参数数组启动，不把用户输入拼进 shell。
- Origin 白名单：扩展页通过 `host_permissions` 访问本地 HTTP 时可能**不带 Origin**，因此缺失 Origin 被允许；任何带有 Origin 且不是配置扩展 ID 的网页请求都会返回 `403`（CORS 响应也只反射该固定扩展 Origin）。浏览器普通网页无法伪造 Origin。这与本机任意原生程序本来就能直接访问 localhost 是同一类本地信任边界。
- 请求体上限 8 MB，禁止跨源预检以外的方法；未知路径 404。JSON 只把 `code` 字段发给已启动的 ipykernel，Rust 层不执行字符串。
- 调用 `ipykernel` 是真实的本地代码执行，等同你在终端运行 Python。仅运行你信任的 Notebook 代码；不要点击来源不明 Notebook 的运行按钮。浏览器不会自动运行任何代码单元（只有打开文件时自动启动内核）。
- 没有遥测、没有网络上传；内核进程由 Python 侧管理，Companion 结束时 stdin 管道关闭会触发内核关闭。

## HTTP API（供插件调用）

| 方法 & 路径 | 说明 |
|---|---|
| `GET /api/health` | `{ok,name,version,pid,kernelRunning,python,workdir}` |
| `POST /api/kernel/start` | 若未启动则启动 `python -u kernel_worker.py`，等待 worker 的 `ready`；幂等 |
| `POST /api/kernel/execute` | JSON `{ "code": "..." }` → `{ok, type:"result", outputs:[...], execution_count}`；自动启动内核 |
| `POST /api/kernel/stop` | 尝试优雅 shutdown；返回 `{ok,kernelRunning:false,version}` |

输出结构遵循 Jupyter messaging 的 `stream` / `execute_result` / `display_data` / `error`；插件只渲染 `text/plain`、`image/png`、`image/jpeg`、`image/svg+xml`、`text/html`（HTML 输出放在 `sandbox=""` iframe 中，不执行其中的脚本）。执行输出仅留在页面内存，不写回 `.ipynb`。

## 从源码重建

```powershell
cd companion
cargo build --release
copy target\release\folio-companion.exe .\folio-companion.exe
```

需要 Rust 1.85+（edition 2024），在本机使用隔离的 Rust 1.101 工具链构建。扩展 README 中的 `npm run build:wasm` 环境说明同样适用于 cargo 的 TMP 设置；本机直接使用 `.toolchain` 工具链：

```powershell
$tc = "D:\Answer\Programming\folio-desk\.toolchain\rustup\toolchains\stable-x86_64-pc-windows-msvc\bin"
$env:PATH = "$tc;$env:PATH"
$env:RUSTUP_HOME = "D:\Answer\Programming\folio-desk\.toolchain\rustup"
$env:CARGO_HOME = "D:\Answer\Programming\folio-desk\.toolchain\cargo"
$env:CARGO_TARGET_DIR = "D:\Answer\Programming\folio-desk\.cargo-target\companion"
$env:TMP = "D:\Answer\Programming\folio-desk\.tmp"; $env:TEMP = $env:TMP
cargo build --release --manifest-path companion\Cargo.toml
copy .cargo-target\companion\release\folio-companion.exe companion\folio-companion.exe
```

## 已验证

- 直接调用 API：health、kernel/start（约 3.3s 首次启动）、execute（stdout + 42 结果；错误 traceback）、stop；恶意 `Origin: https://evil.example` 返回 403。
- Playwright + Edge 159：打开 Notebook 时没有 Companion → 离线阅读 + 提示；由测试启动 Companion 后点击连接内核；运行代码单元输出 `IPython kernel says hello, Folio Desk!` 与 `[0, 1, 4, 9, 16, 25]`；关闭再打开 Notebook 自动启动内核；点击关闭内核后状态回到未连接。
- 0.2.1 中文管道回归：含中文/emoji 的代码输入与输出、`os.write(1, ...)` 原生 stdout 噪声、`Companion 0.2.1` 状态显示通过；旧 0.2.0 在同一测试中会报 `stream did not contain valid UTF-8`。

版本历史与更完整的验证记录在父目录 `docs/14-v0.2.7-mathop-operator.md`、`docs/13-v0.2.6-display-math-blank-lines.md`、`docs/12-v0.2.5-math-repair.md`、`docs/11-v0.2.4-math-padding.md`、`docs/10-v0.2.3-math.md`、`docs/09-v0.2.2-notebook-timing.md`、`docs/08-v0.2.1-hotfix.md`、`docs/07-v0.2.0-release-notes.md`、`docs/06-test-report.md`。Companion 本身在 0.2.2–0.2.7 未改动，仍为 0.2.1。
