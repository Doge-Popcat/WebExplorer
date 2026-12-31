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

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), ms);
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

async function injectIntoOpenTabs(): Promise<void> {
  let tabs: chrome.tabs.Tab[] = [];
  try {
    tabs = (await withTimeout(chrome.tabs.query({ url: [...DROP_HOST_ORIGINS] }), 3000)) ?? [];
  } catch {
    try {
      tabs = (await withTimeout(chrome.tabs.query({}), 3000)) ?? [];
    } catch {
      return;
    }
  }
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id === undefined || !tab.url || !/^https?:/i.test(tab.url)) return;
      try {
        // Never let a sleeping/hung tab block saving settings or the update
        // reload path; each injection is independently time-boxed.
        await withTimeout(
          chrome.scripting.executeScript({ target: { tabId: tab.id! }, files: [DROP_SCRIPT_FILE] }),
          2500,
        );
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
    // Registration is complete and the setting can be saved immediately.
    // Injecting into already-open tabs is best-effort background work.
    if (injectOpenTabs) void injectIntoOpenTabs().catch(() => undefined);
    return true;
  });
  syncQueue = task.then(() => undefined, () => undefined);
  return task;
}
