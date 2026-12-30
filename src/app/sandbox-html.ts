/**
 * Runs inside Manifest V3's sandboxed extension page: unique opaque origin,
 * no extension API access. It only renders HTML sent by the parent preview.
 */
const CHANNEL = 'folio-html-preview';

function relayLinkClicks(event: MouseEvent): void {
  const target = event.target as Element | null;
  const anchor = target?.closest('a');
  const href = anchor?.getAttribute('href');
  if (!href) return;
  if (/^(?:https?:|mailto:)/i.test(href)) {
    event.preventDefault();
    window.parent.postMessage({ channel: CHANNEL, type: 'open-external', href }, '*');
  }
}

window.addEventListener('message', (event: MessageEvent) => {
  const data = event.data as { channel?: string; type?: string; html?: unknown } | null;
  if (!data || data.channel !== CHANNEL || data.type !== 'render') return;
  const source = typeof data.html === 'string' ? data.html : '<!doctype html><title>空文档</title>';
  document.open();
  document.write(source);
  document.close();
  window.addEventListener('click', relayLinkClicks);
});

window.addEventListener('click', relayLinkClicks);
window.parent.postMessage({ channel: CHANNEL, type: 'ready' }, '*');
