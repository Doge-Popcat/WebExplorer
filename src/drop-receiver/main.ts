import { formatBytes } from '../app/lib/path';
import {
  normalizeDropImportPath,
  sanitizeDropImportName,
  storePendingDropImport,
  validateDropImportPayload,
  writeDropImportDirectory,
} from '../shared/dropImport';

const titleEl = document.getElementById('receiver-title') as HTMLElement;
const detailEl = document.getElementById('receiver-detail') as HTMLElement;
const cardEl = document.getElementById('card') as HTMLElement;
const closeEl = document.getElementById('receiver-close') as HTMLButtonElement;

closeEl.addEventListener('click', () => window.close());

function setProgress(title: string, detail: string): void {
  titleEl.textContent = title;
  detailEl.textContent = detail;
}

function showError(title: string, detail: string): void {
  cardEl.classList.add('failed');
  titleEl.textContent = title;
  detailEl.textContent = detail;
  closeEl.hidden = false;
}

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function readToken(): string | null {
  const token = new URLSearchParams(location.hash.slice(1)).get('token');
  return token && /^[0-9a-f-]{36}$/i.test(token) ? token : null;
}

function main(): void {
  const token = readToken();
  const opener = window.opener as Window | null;
  if (!token) {
    showError('无法识别这次拖放', '请关闭此标签页，然后从来源网页重新拖入文件。');
    return;
  }
  if (!opener) {
    showError('没有找到来源页面', '请关闭此标签页，然后从网页中重新拖入文件；不要直接打开此页面。');
    return;
  }
  let finished = false;
  let timeout = 0;
  const fail = (title: string, detail: string): void => {
    if (finished) return;
    finished = true;
    window.clearTimeout(timeout);
    showError(title, detail);
  };
  timeout = window.setTimeout(() => fail('等待拖放数据超时', '请关闭此标签页后重试；如果文件很多，请尝试减少一次拖入的数量。'), 120_000);

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== opener || !/^https?:\/\//i.test(event.origin)) return;
    const data = event.data as {
      type?: unknown;
      token?: unknown;
      files?: unknown;
      directories?: unknown;
      name?: unknown;
      autoOpenFile?: unknown;
      message?: unknown;
    } | null;
    if (!data || data.token !== token) return;
    if (data.type === 'folio-drop-error') {
      fail('读取拖放内容失败', typeof data.message === 'string' ? data.message.slice(0, 600) : '来源页面无法读取文件。');
      return;
    }
    if (data.type !== 'folio-drop-files' || finished) return;
    finished = true;
    window.clearTimeout(timeout);
    void (async () => {
      try {
        const incoming = validateDropImportPayload(data.files, data.directories);
        const displayName = sanitizeDropImportName(data.name);
        setProgress('正在导入拖放副本…', `共 ${incoming.files.length} 个文件，${formatBytes(incoming.totalBytes)}。不会修改原文件。`);
        const autoOpen = typeof data.autoOpenFile === 'string' ? normalizeDropImportPath(data.autoOpenFile) : null;
        const id = crypto.randomUUID();
        const meta = await writeDropImportDirectory(
          id,
          incoming,
          displayName,
          autoOpen,
          (done, total, path) => setProgress(`正在复制文件（${done}/${total}）…`, `正在写入副本“${path}”，请不要关闭此标签页。`),
        );
        await storePendingDropImport(meta);
        setProgress('导入完成，正在打开 Folio Desk…', `已创建 ${incoming.files.length} 个文件的 OPFS 副本，原文件未被修改。`);
        location.replace(`${chrome.runtime.getURL('app.html')}?dropImport=${encodeURIComponent(id)}`);
      } catch (reason) {
        showError('导入失败', `${messageOf(reason)}。原文件未被修改；请关闭此标签页后重试。`);
      }
    })();
  });

  setProgress('正在读取拖放的文件…', '请在来源页面保持拖放内容不变，直到导入完成。');
  opener.postMessage({ type: 'folio-drop-ready', token }, '*');
}

main();
