import { loadSettings } from './shared/settings';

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

chrome.runtime.onInstalled.addListener(() => {
  void openOnBoot();
});

chrome.runtime.onStartup.addListener(() => {
  void openOnBoot();
});

chrome.action.onClicked.addListener(() => {
  void openDesk();
});
