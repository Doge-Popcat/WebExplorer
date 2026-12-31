/*
 * Folio Desk — opt-in browser-wide file drop receiver.
 *
 * This classic content script runs in the extension's isolated world on
 * http(s) pages after the user enables the setting and grants host access.
 * Files are copied into an extension-origin OPFS import workspace. Original
 * files are never opened for writing, so page/browser default handling and
 * other Folio Desk tabs cannot race on the same file.
 */
(() => {
  'use strict';

  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) return;
  const RECEIVER_URL = chrome.runtime.getURL('drop-receiver.html');
  const APP_ORIGIN = new URL(RECEIVER_URL).origin;
  const MAX_FILES = 500;
  const MAX_BYTES = 300 * 1024 * 1024;
  const MAX_DIRECTORIES = 2000;
  const MAX_DEPTH = 32;

  const state = globalThis.__folioDropImportState ?? (globalThis.__folioDropImportState = {
    installed: false,
    active: true,
    overlayHost: null,
    overlayShadow: null,
    noticeTimer: 0,
  });

  if (state.installed) {
    state.active = true;
    return;
  }
  state.installed = true;
  state.active = true;
  let pendingImport = null;

  function isFileDrag(event) {
    const types = event.dataTransfer && event.dataTransfer.types;
    if (!types) return false;
    for (let index = 0; index < types.length; index += 1) {
      if (types[index] === 'Files') return true;
    }
    return false;
  }

  function ensureOverlay() {
    if (state.overlayHost && state.overlayHost.isConnected) return state.overlayHost;
    if (!document.documentElement) return null;
    const host = document.createElement('div');
    host.id = 'folio-drop-import-overlay';
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:none;';
    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.innerHTML = [
      '<style>',
      '.backdrop{position:absolute;inset:0;display:flex;align-items:flex-start;justify-content:center;padding:28px;background:rgba(15,23,42,.18);font-family:"Segoe UI","Microsoft YaHei",system-ui,sans-serif;}',
      '.card{max-width:620px;padding:18px 22px;border-radius:16px;background:#172033;color:#f8fafc;box-shadow:0 18px 55px rgba(0,0,0,.32);border:1px solid rgba(148,163,184,.35);}',
      '.eyebrow{font-size:11px;letter-spacing:.13em;font-weight:700;color:#93c5fd;}',
      '.title{margin-top:6px;font-size:18px;font-weight:700;}',
      '.detail{margin-top:6px;font-size:13px;line-height:1.65;color:#cbd5e1;}',
      '</style>',
      '<div class="backdrop"><div class="card">',
      '<div class="eyebrow">FOLIO DESK · 拖放导入</div>',
      '<div class="title">松开以打开拖放副本</div>',
      '<div class="detail">文件会复制到浏览器内的 OPFS 工作区，原文件不会被修改。按住 Shift 可交给网页默认处理。</div>',
      '</div></div>',
    ].join('');
    document.documentElement.appendChild(host);
    state.overlayHost = host;
    state.overlayShadow = shadow;
    return host;
  }

  function setOverlay(title, detail) {
    const host = ensureOverlay();
    if (!host) return;
    const titleEl = state.overlayShadow && state.overlayShadow.querySelector('.title');
    const detailEl = state.overlayShadow && state.overlayShadow.querySelector('.detail');
    if (titleEl) titleEl.textContent = title;
    if (detailEl) detailEl.textContent = detail;
    host.style.display = 'block';
  }

  function showDropHint() {
    window.clearTimeout(state.noticeTimer);
    state.noticeTimer = 0;
    setOverlay(
      '松开以打开拖放副本',
      '文件会复制到浏览器内的 OPFS 工作区，原文件不会被修改。按住 Shift 可交给网页默认处理。',
    );
  }

  function flashNotice(message) {
    setOverlay('Folio Desk', message);
    window.clearTimeout(state.noticeTimer);
    state.noticeTimer = window.setTimeout(hideOverlay, 4500);
  }

  function hideOverlay() {
    window.clearTimeout(state.noticeTimer);
    state.noticeTimer = 0;
    if (state.overlayHost) state.overlayHost.style.display = 'none';
  }

  function shouldIntercept(event) {
    return Boolean(state.active && event.isTrusted && isFileDrag(event));
  }

  function onDragEnter(event) {
    if (!shouldIntercept(event)) return;
    if (event.shiftKey || event.altKey) {
      hideOverlay();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    showDropHint();
  }

  function onDragOver(event) {
    if (!shouldIntercept(event)) return;
    if (event.shiftKey || event.altKey) {
      hideOverlay();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    showDropHint();
  }

  function onDragLeave(event) {
    if (!state.active) return;
    // relatedTarget is null when the pointer leaves the top-level window.
    if (!event.relatedTarget) hideOverlay();
  }

  function onDragEnd() {
    hideOverlay();
  }

  function onDrop(event) {
    if (!state.active || !event.isTrusted || !isFileDrag(event)) return;
    if (event.shiftKey || event.altKey) {
      hideOverlay();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    hideOverlay();
    if (pendingImport) {
      flashNotice('上一次拖放仍在导入，请稍候再试。');
      return;
    }

    const transfer = event.dataTransfer;
    const items = Array.from((transfer && transfer.items) || []);
    const entries = [];
    const directFiles = [];
    if (items.length > 0) {
      for (const item of items) {
        if (!item || item.kind !== 'file') continue;
        let entry = null;
        try {
          entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
        } catch {
          entry = null;
        }
        if (entry) {
          entries.push(entry);
        } else {
          const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
          if (file) directFiles.push(file);
        }
      }
    } else {
      directFiles.push(...Array.from((transfer && transfer.files) || []));
    }
    if (entries.length === 0 && directFiles.length === 0) {
      flashNotice('拖放内容中没有可读取的文件或文件夹。');
      return;
    }

    const token = crypto.randomUUID();
    let receiver = null;
    try {
      // Must be called synchronously inside the drop handler so the browser
      // treats it as part of the original user gesture.
      receiver = window.open(`${RECEIVER_URL}#token=${encodeURIComponent(token)}`, '_blank');
    } catch {
      receiver = null;
    }
    if (!receiver) {
      flashNotice('浏览器阻止了新标签页。请允许 Folio Desk 打开标签页后重试。');
      return;
    }

    const pending = { token, receiver, entries, directFiles, phase: 'waiting', timer: 0 };
    pendingImport = pending;
    pending.timer = window.setTimeout(() => {
      if (pendingImport === pending) {
        pendingImport = null;
        flashNotice('无法连接 Folio Desk 导入页面，请重试。');
      }
    }, 15000);
  }

  function entryToFile(entry) {
    return new Promise((resolve, reject) => entry.file(resolve, reject));
  }

  function readDirectoryBatch(reader) {
    return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
  }

  async function collectDrop(pending) {
    const entries = pending.entries.filter((entry) => entry && entry.name && (entry.isFile || entry.isDirectory));
    const directFiles = pending.directFiles.filter(Boolean);
    const topCount = entries.length + directFiles.length;
    if (topCount === 0) throw new Error('拖放内容中没有可导入的文件或文件夹');

    const singleDirectory = entries.length === 1 && directFiles.length === 0 && entries[0].isDirectory;
    const singleFile = topCount === 1 && !singleDirectory;
    let name;
    if (topCount === 1) name = entries.length === 1 ? entries[0].name : directFiles[0].name;
    else name = `${topCount} 项`;
    name = String(name || '拖放导入').slice(0, 200);

    const files = [];
    const directories = [];
    let totalBytes = 0;
    let directoryCount = 0;

    function addFile(path, file) {
      if (files.length >= MAX_FILES) {
        throw new Error(`文件过多；一次最多导入 ${MAX_FILES} 个文件`);
      }
      if (totalBytes + file.size > MAX_BYTES) {
        throw new Error('拖放内容过大；一次最多导入 300 MB（建议只拖入需要的文件或较小文件夹）');
      }
      totalBytes += file.size;
      files.push({ path, file });
    }

    function addDirectory(path) {
      directoryCount += 1;
      if (directoryCount > MAX_DIRECTORIES) throw new Error('文件夹数量过多，请缩小拖放范围后重试');
      directories.push(path);
    }

    async function walkDirectory(directory, prefix, depth) {
      if (depth > MAX_DEPTH) throw new Error('文件夹嵌套过深（最多 32 层）');
      const reader = directory.createReader();
      while (true) {
        const batch = await readDirectoryBatch(reader);
        if (!batch || batch.length === 0) break;
        for (const child of batch) {
          if (child.isDirectory) {
            const path = `${prefix}${child.name}`;
            addDirectory(path);
            await walkDirectory(child, `${path}/`, depth + 1);
          } else if (child.isFile) {
            addFile(`${prefix}${child.name}`, await entryToFile(child));
          }
        }
      }
    }

    for (const entry of entries) {
      if (entry.isDirectory) {
        if (singleDirectory) {
          await walkDirectory(entry, '', 0);
        } else {
          addDirectory(entry.name);
          await walkDirectory(entry, `${entry.name}/`, 0);
        }
      } else if (entry.isFile) {
        addFile(entry.name, await entryToFile(entry));
      }
    }
    for (const file of directFiles) addFile(file.name, file);

    let autoOpenFile = null;
    if (singleFile && files.length === 1) autoOpenFile = files[0].path;
    return { files, directories, totalBytes, name, autoOpenFile };
  }

  async function deliver(pending) {
    try {
      const collected = await collectDrop(pending);
      pending.receiver.postMessage(
        {
          type: 'folio-drop-files',
          token: pending.token,
          files: collected.files,
          directories: collected.directories,
          name: collected.name,
          autoOpenFile: collected.autoOpenFile,
          totalBytes: collected.totalBytes,
        },
        APP_ORIGIN,
      );
    } catch (reason) {
      try {
        pending.receiver.postMessage(
          { type: 'folio-drop-error', token: pending.token, message: String((reason && reason.message) || reason) },
          APP_ORIGIN,
        );
      } catch {
        // Receiver tab may have been closed by the user.
      }
    } finally {
      if (pendingImport === pending) pendingImport = null;
    }
  }

  window.addEventListener('message', (event) => {
    const pending = pendingImport;
    if (!pending || event.source !== pending.receiver) return;
    const data = event.data;
    if (!data || data.token !== pending.token || data.type !== 'folio-drop-ready') return;
    if (pending.phase !== 'waiting') return;
    pending.phase = 'collecting';
    window.clearTimeout(pending.timer);
    void deliver(pending);
  });

  window.addEventListener('dragenter', onDragEnter, true);
  window.addEventListener('dragover', onDragOver, true);
  window.addEventListener('dragleave', onDragLeave, true);
  window.addEventListener('dragend', onDragEnd, true);
  window.addEventListener('drop', onDrop, true);

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes.settings) return;
      const next = changes.settings.newValue;
      state.active = Boolean(next && next.browserFileDrop === true);
      if (!state.active) hideOverlay();
    });
    try {
      chrome.storage.local.get('settings', (stored) => {
        const current = stored && stored.settings;
        if (current && typeof current.browserFileDrop === 'boolean' && !current.browserFileDrop) {
          state.active = false;
          hideOverlay();
        }
      });
    } catch {
      // Older extension contexts may not expose storage here; the setting is
      // still enforced by script registration and the switch itself.
    }
  }
})();
