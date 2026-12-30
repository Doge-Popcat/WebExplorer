export interface CompanionHealth {
  ok: boolean;
  name?: string;
  version?: string;
  pid?: number;
  kernelRunning: boolean;
  python?: string;
  workdir?: string;
}

export interface KernelOutput {
  output_type: string;
  name?: string;
  text?: string | string[];
  data?: Record<string, unknown>;
  ename?: string;
  evalue?: string;
  traceback?: string[];
  execution_count?: number | null;
  metadata?: Record<string, unknown>;
}

export interface KernelResult {
  ok: boolean;
  outputs?: KernelOutput[];
  execution_count?: number | null;
  error?: string;
}

export class CompanionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CompanionError';
  }
}

function baseUrl(port: number): string {
  return `http://127.0.0.1:${port}`;
}

async function request<T>(port: number, path: string, init?: RequestInit, timeoutMs = 15_000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl(port)}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { ...(init?.headers ?? {}) },
    });
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // The error text below still gives a useful message.
    }
    if (!response.ok) {
      const message =
        payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
          ? payload.error
          : `Companion 返回 HTTP ${response.status}`;
      throw new CompanionError(message);
    }
    return payload as T;
  } catch (reason) {
    if (reason instanceof CompanionError) throw reason;
    if ((reason as { name?: string } | undefined)?.name === 'AbortError') {
      throw new CompanionError('Companion 响应超时；请检查内核是否卡在某个输入或正在安装依赖。');
    }
    throw new CompanionError(
      `无法连接 Folio Companion（127.0.0.1:${port}）。请先双击运行 companion/folio-companion.exe，再点重试。`,
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function companionHealth(port: number): Promise<CompanionHealth> {
  return request<CompanionHealth>(port, '/api/health', { method: 'GET' }, 4_000);
}

export async function startKernel(port: number): Promise<CompanionHealth> {
  return request<CompanionHealth>(port, '/api/kernel/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }, 50_000);
}

export async function executeKernelCode(port: number, code: string): Promise<KernelResult> {
  return request<KernelResult>(
    port,
    '/api/kernel/execute',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    },
    150_000,
  );
}

export async function stopKernel(port: number): Promise<CompanionHealth> {
  return request<CompanionHealth>(port, '/api/kernel/stop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }, 12_000);
}
