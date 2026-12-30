"""Bridge between the Rust companion and a real IPython (ipykernel) process.

Protocol: one UTF-8 JSON request per stdin line, one ASCII-safe JSON response
per stdout line. No network sockets are opened by this worker; it uses
Jupyter's local ZMQ channels created by jupyter_client for the kernel process.
"""

import json
import queue
import re
import subprocess
import sys
import time

ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")

# Windows pipes default to the active code page (GBK on this machine) when
# stdout is redirected. The Rust companion's JSON protocol is UTF-8, so make
# both directions explicitly UTF-8 before reading or writing a single byte.
for _stream in (sys.stdin, sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass


def clean_text(value):
    if isinstance(value, list):
        value = "".join(str(item) for item in value)
    if not isinstance(value, str):
        value = str(value)
    return ANSI.sub("", value)


def send(payload):
    # ASCII escapes are valid UTF-8 under every Python stdout encoding; the
    # Rust side decodes them back into real Chinese/Unicode text.
    sys.stdout.write(json.dumps(payload, ensure_ascii=True) + "\n")
    sys.stdout.flush()


def clean_data(data):
    allowed = ("text/plain", "text/html", "image/png", "image/jpeg", "image/svg+xml")
    result = {}
    for mime in allowed:
        if mime in data:
            value = data[mime]
            result[mime] = "".join(value) if isinstance(value, list) else value
    return result


def main():
    try:
        from jupyter_client import KernelManager
    except Exception as exc:  # dependency not installed
        send({"type": "error", "message": f"jupyter_client unavailable: {exc}"})
        return

    km = None
    client = None
    try:
        km = KernelManager(kernel_name="python3")
        # ipykernel inherits stdout by default. Isolate it so a native
        # library/os.write() cannot corrupt the worker's JSON protocol pipe.
        km.start_kernel(stdout=subprocess.DEVNULL)
        client = km.client()
        client.start_channels()
        client.wait_for_ready(timeout=40)
    except Exception as exc:
        send({"type": "error", "message": f"无法启动 IPython 内核：{exc}"})
        try:
            if client is not None:
                client.stop_channels()
            if km is not None:
                km.shutdown_kernel(now=True)
                km.cleanup_connection_file()
                km.cleanup_ipc_files()
        except Exception:
            pass
        return

    send({"type": "ready", "kernel": "python3"})
    try:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                request = json.loads(line)
            except Exception:
                send({"type": "result", "ok": False, "error": "invalid JSON request"})
                continue
            action = request.get("action")
            if action == "shutdown":
                send({"type": "bye"})
                break
            if action != "execute":
                send({"type": "result", "ok": False, "error": "unknown action"})
                continue

            code = request.get("code", "")
            timeout = float(request.get("timeout", 120) or 120)
            try:
                msg_id = client.execute(code, store_history=True, allow_stdin=False)
                outputs = []
                deadline = time.time() + timeout
                idle = False
                while not idle:
                    remaining = deadline - time.time()
                    if remaining <= 0:
                        raise TimeoutError(f"代码执行超过 {int(timeout)} 秒，内核仍在运行。")
                    try:
                        msg = client.get_iopub_msg(timeout=min(1.0, remaining))
                    except queue.Empty:
                        continue
                    if msg.get("parent_header", {}).get("msg_id") != msg_id:
                        continue
                    msg_type = msg.get("msg_type")
                    content = msg.get("content", {})
                    if msg_type == "status":
                        if content.get("execution_state") == "idle":
                            idle = True
                    elif msg_type == "stream":
                        outputs.append({
                            "output_type": "stream",
                            "name": content.get("name", "stdout"),
                            "text": clean_text(content.get("text", "")),
                        })
                    elif msg_type in ("execute_result", "display_data"):
                        outputs.append({
                            "output_type": msg_type,
                            "data": clean_data(content.get("data", {}) or {}),
                            "execution_count": content.get("execution_count"),
                            "metadata": content.get("metadata", {}),
                        })
                    elif msg_type == "error":
                        outputs.append({
                            "output_type": "error",
                            "ename": content.get("ename", "Error"),
                            "evalue": content.get("evalue", ""),
                            "traceback": [clean_text(item) for item in content.get("traceback", [])],
                        })
                    elif msg_type == "clear_output":
                        outputs.clear()

                execution_count = None
                shell_deadline = time.time() + 10
                while time.time() < shell_deadline:
                    try:
                        reply = client.get_shell_msg(timeout=min(1.0, max(0.05, shell_deadline - time.time())))
                    except queue.Empty:
                        continue
                    if reply.get("parent_header", {}).get("msg_id") == msg_id:
                        execution_count = reply.get("content", {}).get("execution_count")
                        break
                send({"type": "result", "ok": True, "outputs": outputs, "execution_count": execution_count})
            except Exception as exc:
                send({"type": "result", "ok": False, "error": str(exc), "outputs": []})
    finally:
        try:
            if client is not None:
                client.stop_channels()
        except Exception:
            pass
        try:
            if km is not None:
                km.shutdown_kernel(now=True)
        except Exception:
            pass
        try:
            if km is not None:
                km.cleanup_connection_file()
                km.cleanup_ipc_files()
        except Exception:
            pass


if __name__ == "__main__":
    main()
