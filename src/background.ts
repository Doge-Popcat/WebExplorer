import { loadSettings } from './shared/settings';
import { syncDropScripts } from './shared/dropAccess';

const APP_PAGE = 'app.html';

/**
 * Open the workbench, or focus an existing instance. Kept dependency-free:
 * the service worker is intentionally tiny and may be suspended at any time.
 */
async function openDesk(): Promise<void> {
  const url = chrome.runtime.getURL(APP_PAGE);
  try {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.TAB],
      documentUrls: [url],
    });
    const existing = contexts.find((context) => context.tabId !== chrome.tabs.TAB_ID_NONE);
    if (existing) {
      await chrome.tabs.update(existing.tabId, { active: true });
      if (existing.windowId !== undefined) {
        await chrome.windows.update(existing.windowId, { focused: true });
      }
      return;
    }
  } catch {
    // getContexts can be unavailable on older builds; creating a tab is a safe fallback.
  }
  await chrome.tabs.create({ url, active: true });
}

async function openOnBoot(): Promise<void> {
  try {
    const settings = await loadSettings();
    if (settings.autoOpenOnStartup) await openDesk();
  } catch (error) {
    console.error('[Folio Desk] startup open failed', error);
  }
}

async function reconcileDropScripts(injectOpenTabs: boolean): Promise<void> {
  try {
    const settings = await loadSettings();
    await syncDropScripts(settings.browserFileDrop, injectOpenTabs && settings.browserFileDrop);
  } catch (error) {
    console.error('[Folio Desk] drop content-script sync failed', error);
  }
}

// Reconcile persisted dynamic registrations whenever the worker starts (e.g.
// after an extension update or browser restart).
void reconcileDropScripts(false);

async function reloadExistingOnUpdate(): Promise<boolean> {
  const url = chrome.runtime.getURL(APP_PAGE);
  try {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.TAB],
      documentUrls: [url],
    });
    let reloaded = false;
    for (const context of contexts) {
      if (context.tabId === chrome.tabs.TAB_ID_NONE) continue;
      try {
        await chrome.tabs.reload(context.tabId);
        reloaded = true;
      } catch {
        // A tab that is already gone is not an error for the update path.
      }
    }
    return reloaded;
  } catch {
    return false;
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  void reconcileDropScripts(true);
  if (details.reason === 'update') {
    // After reloading an unpacked extension an old app tab would keep running
    // the previous bundle (or become orphaned). Refresh it so the user never
    // tests a stale version by accident. If no tab exists, follow auto-open.
    void (async () => {
      const reloaded = await reloadExistingOnUpdate();
      if (reloaded) return;
      await openOnBoot();
    })();
    return;
  }
  void openOnBoot();
});

chrome.runtime.onStartup.addListener(() => {
  void openOnBoot();
  void reconcileDropScripts(true);
});

chrome.permissions.onRemoved.addListener(() => {
  void reconcileDropScripts(false);
});

chrome.action.onClicked.addListener(() => {
  void openDesk();
});
