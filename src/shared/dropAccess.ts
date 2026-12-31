/** Runtime plumbing for the opt-in "drop on any http(s) page" import feature. */

export const DROP_HOST_ORIGINS = ['http://*/*', 'https://*/*'] as const;
const DROP_SCRIPT_ID = 'folio-browser-drop-main';
const DROP_SCRIPT_FILE = 'drop-main.js';

async function unregisterDropScripts(): Promise<void> {
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [DROP_SCRIPT_ID] });
  } catch {
    // Unknown id / no registration is fine.
  }
}

async function injectIntoOpenTabs(): Promise<void> {
  let tabs: chrome.tabs.Tab[] = [];
  try {
    tabs = await chrome.tabs.query({ url: [...DROP_HOST_ORIGINS] });
  } catch {
    try {
      tabs = await chrome.tabs.query({});
    } catch {
      return;
    }
  }
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id === undefined || !tab.url || !/^https?:/i.test(tab.url)) return;
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [DROP_SCRIPT_FILE] });
      } catch {
        // Pages that cannot be scripted (discarded, closed, restricted) are skipped.
      }
    }),
  );
}

/** True when the user granted the optional http/https host permission. */
export async function hasDropHostAccess(): Promise<boolean> {
  try {
    return await chrome.permissions.contains({ origins: [...DROP_HOST_ORIGINS] });
  } catch {
    return false;
  }
}

/**
 * Must be called from a user gesture (the explicit Authorize button). Resolves
 * false after `timeoutMs` if the native browser prompt is not answered, so UI
 * state can never hang on an invisible/dismissed prompt. A late Allow can still
 * grant the permission; callers re-check hasDropHostAccess before saving/closing.
 */
export async function requestDropHostAccess(timeoutMs = 30_000): Promise<boolean> {
  if (await hasDropHostAccess()) return true;
  try {
    const request = chrome.permissions.request({ origins: [...DROP_HOST_ORIGINS] });
    if (timeoutMs <= 0) return await request;
    return await Promise.race([
      request,
      new Promise<boolean>((resolve) => {
        globalThis.setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } catch {
    return false;
  }
}

export async function revokeDropHostAccess(): Promise<void> {
  try {
    await chrome.permissions.remove({ origins: [...DROP_HOST_ORIGINS] });
  } catch {
    // Permission may already be gone.
  }
}

let syncQueue: Promise<void> = Promise.resolve();

/**
 * Register/unregister the isolated content script according to the setting
 * and granted permission. When enabling, best-effort inject into open pages
 * so the feature works without manually refreshing every tab.
 */
export function syncDropScripts(enabled: boolean, injectOpenTabs = false): Promise<boolean> {
  const task = syncQueue.then(async (): Promise<boolean> => {
    if (!enabled) {
      await unregisterDropScripts();
      return false;
    }
    if (!(await hasDropHostAccess())) {
      await unregisterDropScripts();
      return false;
    }
    let registered: chrome.scripting.RegisteredContentScript[] = [];
    try {
      registered = await chrome.scripting.getRegisteredContentScripts({ ids: [DROP_SCRIPT_ID] });
    } catch {
      registered = [];
    }
    if (registered.length === 0) {
      await unregisterDropScripts();
      await chrome.scripting.registerContentScripts([
        {
          id: DROP_SCRIPT_ID,
          matches: [...DROP_HOST_ORIGINS],
          js: [DROP_SCRIPT_FILE],
          runAt: 'document_start',
          persistAcrossSessions: true,
          allFrames: false,
        },
      ]);
    }
    if (injectOpenTabs) await injectIntoOpenTabs();
    return true;
  });
  syncQueue = task.then(() => undefined, () => undefined);
  return task;
}
