import { createRoot } from 'react-dom/client';
import App from './App';
import './app.css';

const container = document.getElementById('root');
if (!container) throw new Error('Folio Desk: #root not found');
createRoot(container).render(<App />);

// When an unpacked extension is reloaded, the previous page's extension context
// is invalidated: chrome.runtime.getURL etc. throw. Reload automatically so the
// user never keeps interacting with a stale bundle (which looks like a hang).
let refreshingForExtensionUpdate = false;
function refreshIfExtensionContextIsGone(): void {
  if (refreshingForExtensionUpdate) return;
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.id && typeof chrome.runtime.getURL === 'function') {
      chrome.runtime.getURL('app.html');
      return;
    }
  } catch {
    // Fall through to reload.
  }
  refreshingForExtensionUpdate = true;
  window.location.reload();
}
window.setInterval(refreshIfExtensionContextIsGone, 2000);
window.addEventListener('focus', refreshIfExtensionContextIsGone);
