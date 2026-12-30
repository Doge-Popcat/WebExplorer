#![forbid(unsafe_code)]
//! Folio Desk local companion.
//!
//! A deliberately small HTTP/1.1 server bound to loopback only. Its single
//! purpose is to bridge the browser sandbox to a real IPython kernel: the
//! browser cannot start local processes, so an opt-in companion does it.

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

const VERSION: &str = env!("CARGO_PKG_VERSION");
const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;

fn default_listen() -> String { "127.0.0.1:17321".to_string() }
fn default_origin() -> String { "chrome-extension://jchlncoapcmkdcaemjcjdelhenkdgjhl".to_string() }
fn default_python() -> String { "python".to_string() }
fn default_worker() -> String { "kernel_worker.py".to_string() }
fn default_workdir() -> String { ".".to_string() }
fn default_timeout() -> u64 { 120 }

#[derive(Clone, Deserialize, Serialize)]
struct Config {
    #[serde(default = "default_listen")]
    listen: String,
    #[serde(default = "default_origin")]
    allowed_origin: String,
    #[serde(default = "default_python")]
    python: String,
    #[serde(default = "default_worker")]
    kernel_worker: String,
    #[serde(default = "default_workdir")]
    workdir: String,
    #[serde(default = "default_timeout")]
    execute_timeout_seconds: u64,
}

struct Kernel {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
}

impl Kernel {
    fn read_message(&mut self) -> Result<Value, String> {
        // Read raw bytes and decode lossily: Windows' legacy stdout encoding
        // (GBK/cp936 here) must never turn a kernel character into a fatal
        // stream error. Ignore non-protocol lines so a stray library print
        // cannot desynchronise the JSON bridge either.
        let mut raw = Vec::new();
        for _ in 0..32 {
            raw.clear();
            match self.stdout.read_until(b'\n', &mut raw) {
                Ok(0) => return Err("IPython worker 已退出（没有返回结果）".to_string()),
                Ok(_) => {}
                Err(error) => return Err(format!("读取 worker 输出失败：{error}")),
            }
            let line = String::from_utf8_lossy(&raw);
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            match serde_json::from_str::<Value>(trimmed) {
                Ok(value) => return Ok(value),
                Err(error) => {
                    let preview: String = trimmed.chars().take(240).collect();
                    eprintln!("[folio-companion] 忽略非 JSON 的 worker 噪声行：{preview}（{error}）");
                }
            }
        }
        Err("worker 输出持续不是有效 JSON 协议行".to_string())
    }

    fn send(&mut self, value: &Value) -> Result<(), String> {
        let mut line = value.to_string();
        line.push('\n');
        self.stdin
            .write_all(line.as_bytes())
            .and_then(|_| self.stdin.flush())
            .map_err(|error| format!("写入 worker 失败：{error}"))
    }

    fn shutdown(mut self) {
        let _ = self.send(&json!({ "action": "shutdown" }));
        let _ = self.read_message();
        match self.child.try_wait() {
            Ok(Some(_)) => {}
            _ => {
                let _ = self.child.kill();
                let _ = self.child.wait();
            }
        }
    }
}

struct AppState {
    config: Config,
    kernel: Option<Kernel>,
}

impl AppState {
    fn worker_path(&self) -> PathBuf {
        PathBuf::from(&self.config.kernel_worker)
    }

    fn workdir(&self) -> PathBuf {
        PathBuf::from(&self.config.workdir)
    }

    fn start_kernel(&mut self) -> Result<(), String> {
        if let Some(kernel) = &mut self.kernel {
            match kernel.child.try_wait() {
                Ok(Some(_)) => self.kernel = None,
                Ok(None) => return Ok(()),
                Err(error) => return Err(format!("检查 kernel 进程失败：{error}")),
            }
        }
        if !self.workdir().is_dir() {
            return Err(format!("workdir 不存在：{}", self.workdir().display()));
        }
        if !self.worker_path().is_file() {
            return Err(format!("找不到 kernel_worker.py：{}", self.worker_path().display()));
        }
        let mut child = Command::new(&self.config.python)
            .arg("-X")
            .arg("utf8")
            .arg("-u")
            .arg(self.worker_path())
            .current_dir(self.workdir())
            .env("PYTHONUTF8", "1")
            .env("PYTHONIOENCODING", "utf-8")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .spawn()
            .map_err(|error| format!("无法启动 Python（{}）：{error}", self.config.python))?;
        let stdin = child.stdin.take().ok_or_else(|| "无法获取 worker stdin".to_string())?;
        let stdout = child.stdout.take().ok_or_else(|| "无法获取 worker stdout".to_string())?;
        let mut kernel = Kernel { child, stdin, stdout: BufReader::new(stdout) };
        match kernel.read_message() {
            Ok(message) if message.get("type").and_then(Value::as_str) == Some("ready") => {
                self.kernel = Some(kernel);
                Ok(())
            }
            Ok(message) => {
                let message_text = message.get("message").and_then(Value::as_str).unwrap_or("未知错误").to_string();
                kernel.shutdown();
                Err(message_text)
            }
            Err(error) => {
                kernel.shutdown();
                Err(error)
            }
        }
    }

    fn health(&mut self) -> Value {
        if let Some(kernel) = &mut self.kernel {
            if matches!(kernel.child.try_wait(), Ok(Some(_))) {
                self.kernel = None;
            }
        }
        json!({
            "ok": true,
            "name": "folio-companion",
            "version": VERSION,
            "pid": std::process::id(),
            "kernelRunning": self.kernel.is_some(),
            "python": self.config.python,
            "workdir": self.workdir().display().to_string(),
        })
    }

    fn execute(&mut self, code: &str) -> Result<Value, String> {
        self.start_kernel()?;
        let kernel = self.kernel.as_mut().ok_or_else(|| "kernel 未启动".to_string())?;
        let request = json!({
            "action": "execute",
            "code": code,
            "timeout": self.config.execute_timeout_seconds,
        });
        kernel.send(&request)?;
        let response = kernel.read_message()?;
        if response.get("type").and_then(Value::as_str) == Some("result") {
            Ok(response)
        } else if let Some(message) = response.get("message").and_then(Value::as_str) {
            Err(message.to_string())
        } else {
            Err("worker 返回了未知响应".to_string())
        }
    }
}

struct Request {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

fn read_request(stream: &mut TcpStream) -> Result<Request, String> {
    stream.set_read_timeout(Some(Duration::from_secs(20))).map_err(|error| error.to_string())?;
    let mut reader = BufReader::new(stream.try_clone().map_err(|error| error.to_string())?);
    let mut buffer = Vec::new();
    let mut content_length = 0usize;
    let mut request_line = String::new();
    let mut header_count = 0usize;
    loop {
        let mut line = String::new();
        let read = reader.read_line(&mut line).map_err(|error| format!("读取请求失败：{error}"))?;
        if read == 0 {
            return Err("连接已关闭".to_string());
        }
        buffer.extend_from_slice(line.as_bytes());
        if buffer.len() > 64 * 1024 {
            return Err("请求头过大".to_string());
        }
        if line == "\r\n" {
            break;
        }
        header_count += 1;
        if header_count > 100 {
            return Err("请求头过多".to_string());
        }
        if request_line.is_empty() {
            request_line = line.trim_end().to_string();
        } else if let Some((name, value)) = line.split_once(':') {
            let lower = name.trim().to_ascii_lowercase();
            if lower == "content-length" {
                content_length = value.trim().parse::<usize>().map_err(|_| "无效 Content-Length".to_string())?;
            }
        }
    }
    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 3 {
        return Err("无效 HTTP 请求行".to_string());
    }
    let mut headers = HashMap::new();
    for line in String::from_utf8_lossy(&buffer).lines().skip(1) {
        if let Some((name, value)) = line.split_once(':') {
            headers.insert(name.trim().to_ascii_lowercase(), value.trim().to_string());
        }
    }
    if content_length > MAX_BODY_BYTES {
        return Err("请求体过大".to_string());
    }
    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        reader.read_exact(&mut body).map_err(|error| format!("读取请求体失败：{error}"))?;
    }
    Ok(Request { method: parts[0].to_string(), path: parts[1].split('?').next().unwrap_or(parts[1]).to_string(), headers, body })
}

fn reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        413 => "Payload Too Large",
        500 => "Internal Server Error",
        _ => "OK",
    }
}

fn send_response(stream: &mut TcpStream, config: &Config, status: u16, body: &[u8], preflight: bool) {
    let mut head = format!(
        "HTTP/1.1 {status} {}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\nVary: Origin\r\nAccess-Control-Allow-Origin: {}\r\n",
        reason(status),
        body.len(),
        config.allowed_origin
    );
    if preflight {
        head.push_str("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: content-type\r\nAccess-Control-Max-Age: 600\r\nAccess-Control-Allow-Private-Network: true\r\n");
    }
    head.push_str("\r\n");
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn handle_connection(mut stream: TcpStream, state: Arc<Mutex<AppState>>) {
    let config = { state.lock().map(|guard| guard.config.clone()).unwrap_or_else(|_| Config { listen: default_listen(), allowed_origin: default_origin(), python: default_python(), kernel_worker: default_worker(), workdir: default_workdir(), execute_timeout_seconds: default_timeout() }) };
    let request = match read_request(&mut stream) {
        Ok(request) => request,
        Err(error) => {
            let body = json!({"ok": false, "error": error}).to_string();
            let error_response = Config { allowed_origin: config.allowed_origin.clone(), ..config };
            send_response(&mut stream, &error_response, 400, body.as_bytes(), false);
            return;
        }
    };
    // Chrome extension fetches with a host permission can omit Origin. Normal
    // web pages always send one, so absent Origin is allowed here while any
    // mismatching web Origin is rejected (and CORS still reflects only the
    // single configured extension origin).
    let received_origin = request.headers.get("origin").map(String::as_str);
    if received_origin.is_some() && received_origin != Some(config.allowed_origin.as_str()) {
        eprintln!("[folio-companion] rejected request with disallowed Origin: {received_origin:?}");
        let body = json!({"ok": false, "error": "origin is not allowed"}).to_string();
        // Do not reflect an ungranted Origin in CORS headers.
        let denied = Config { allowed_origin: "null".to_string(), ..config };
        send_response(&mut stream, &denied, 403, body.as_bytes(), false);
        return;
    }
    if request.method == "OPTIONS" {
        send_response(&mut stream, &config, 204, b"", true);
        return;
    }

    let result: Result<Value, (u16, String)> = match (request.method.as_str(), request.path.as_str()) {
        ("GET", "/api/health") => {
            let mut guard = state.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
            Ok(guard.health())
        }
        ("POST", "/api/kernel/start") => {
            let mut guard = state.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
            match guard.start_kernel() {
                Ok(()) => Ok(guard.health()),
                Err(error) => Err((500, error)),
            }
        }
        ("POST", "/api/kernel/execute") => {
            let payload: Value = match serde_json::from_slice(&request.body) {
                Ok(value) => value,
                Err(_) => {
                    return_400(&mut stream, &config, "请求体不是有效 JSON");
                    return;
                }
            };
            let Some(code) = payload.get("code").and_then(Value::as_str) else {
                return_400(&mut stream, &config, "缺少字符串字段 code");
                return;
            };
            let mut guard = state.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
            match guard.execute(code) {
                Ok(value) => Ok(value),
                Err(error) => {
                    // A dead or broken worker is reset so the next request starts cleanly.
                    if let Some(kernel) = guard.kernel.take() {
                        kernel.shutdown();
                    }
                    Err((500, error))
                }
            }
        }
        ("POST", "/api/kernel/stop") => {
            let mut guard = state.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
            if let Some(kernel) = guard.kernel.take() {
                kernel.shutdown();
            }
            Ok(json!({"ok": true, "kernelRunning": false, "version": VERSION}))
        }
        (_, path) if !["/api/health", "/api/kernel/start", "/api/kernel/execute", "/api/kernel/stop"].contains(&path) => Err((404, "未知 API".to_string())),
        _ => Err((405, "不支持的请求方法".to_string())),
    };
    let (status, body) = match result {
        Ok(value) => (200, value),
        Err((status, error)) => (status, json!({"ok": false, "error": error})),
    };
    send_response(&mut stream, &config, status, body.to_string().as_bytes(), false);
}

fn return_400(stream: &mut TcpStream, config: &Config, message: &str) {
    let body = json!({"ok": false, "error": message}).to_string();
    send_response(stream, config, 400, body.as_bytes(), false);
}

fn parse_args() -> Result<PathBuf, String> {
    let mut args = std::env::args().skip(1);
    let mut config_path: Option<PathBuf> = None;
    while let Some(arg) = args.next() {
        if arg == "--config" {
            config_path = Some(PathBuf::from(args.next().ok_or_else(|| "--config 需要文件路径".to_string())?));
        } else if arg == "--version" {
            println!("folio-companion {VERSION}");
            std::process::exit(0);
        } else if arg == "--help" || arg == "-h" {
            println!("Folio Desk Companion {VERSION}\n\n用法: folio-companion.exe [--config config.json]\n\n默认读取可执行文件同目录下的 config.json。仅监听 127.0.0.1，供固定扩展 ID 调用。");
            std::process::exit(0);
        } else {
            return Err(format!("未知参数：{arg}"));
        }
    }
    if let Some(path) = config_path {
        return Ok(path);
    }
    let executable = std::env::current_exe().map_err(|error| format!("无法确定可执行文件目录：{error}"))?;
    Ok(executable.parent().unwrap_or_else(|| Path::new(".")).join("config.json"))
}

fn resolve_paths(config_path: &Path, mut config: Config) -> Result<Config, String> {
    let base = config_path.parent().unwrap_or_else(|| Path::new(".")).to_path_buf();
    if Path::new(&config.kernel_worker).is_relative() {
        config.kernel_worker = base.join(&config.kernel_worker).display().to_string();
    }
    if Path::new(&config.workdir).is_relative() {
        config.workdir = base.join(&config.workdir).display().to_string();
    }
    let listen = config.listen.parse::<std::net::SocketAddr>().map_err(|error| format!("listen 地址无效（需要 127.0.0.1:端口）：{error}"))?;
    if !listen.ip().is_loopback() {
        return Err("为安全起见，companion 只允许监听回环地址（如 127.0.0.1:17321）".to_string());
    }
    if config.allowed_origin != "chrome-extension://jchlncoapcmkdcaemjcjdelhenkdgjhl" {
        eprintln!("[notice] allowed_origin 不是默认 Folio Desk 扩展 ID，请确认 manifest key 与浏览器中的扩展相匹配。");
    }
    if config.execute_timeout_seconds < 1 || config.execute_timeout_seconds > 3600 {
        return Err("execute_timeout_seconds 应在 1 到 3600 之间".to_string());
    }
    Ok(config)
}

fn main() {
    let config_path = match parse_args() {
        Ok(path) => path,
        Err(error) => {
            eprintln!("[folio-companion] {error}");
            std::process::exit(2);
        }
    };
    let raw = match std::fs::read_to_string(&config_path) {
        Ok(raw) => raw,
        Err(error) => {
            eprintln!("[folio-companion] 无法读取配置 {}：{error}", config_path.display());
            std::process::exit(1);
        }
    };
    let config: Config = match serde_json::from_str(&raw) {
        Ok(config) => config,
        Err(error) => {
            eprintln!("[folio-companion] config.json 无效：{error}");
            std::process::exit(1);
        }
    };
    let config = match resolve_paths(&config_path, config) {
        Ok(config) => config,
        Err(error) => {
            eprintln!("[folio-companion] {error}");
            std::process::exit(1);
        }
    };
    let listener = match TcpListener::bind(&config.listen) {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!("[folio-companion] 无法监听 {}：{error}", config.listen);
            std::process::exit(1);
        }
    };
    println!("Folio Desk Companion v{VERSION}");
    println!("Listening on http://{}", config.listen);
    println!("Allowed extension origin: {}", config.allowed_origin);
    println!("Python: {} | worker: {}", config.python, config.kernel_worker);
    println!("Working directory for kernels: {}", config.workdir);
    println!("Press Ctrl+C to stop. The companion only listens on loopback.");
    let state = Arc::new(Mutex::new(AppState { config, kernel: None }));
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let shared = Arc::clone(&state);
                thread::spawn(move || handle_connection(stream, shared));
            }
            Err(error) => eprintln!("[folio-companion] accept failed: {error}"),
        }
    }
}
