let highlighterPromise: Promise<typeof import('highlight.js/lib/common')> | null = null;

/** Lazily highlights fenced code blocks in a rendered Markdown container. */
export async function highlightCodeBlocks(root: HTMLElement): Promise<void> {
  const blocks = Array.from(root.querySelectorAll<HTMLElement>('pre code')).filter((el) =>
    /(?:^|\s)language-[\w+-]+/.test(el.className),
  );
  if (blocks.length === 0) return;
  if (!highlighterPromise) highlighterPromise = import('highlight.js/lib/common');
  const module = await highlighterPromise;
  const hljs = module.default;
  for (const block of blocks) {
    const match = /(?:^|\s)language-([\w+-]+)/.exec(block.className);
    if (!match) continue;
    if (!hljs.getLanguage(match[1])) continue;
    try {
      block.removeAttribute('data-highlighted');
      hljs.highlightElement(block);
    } catch {
      // A code fence should never break the whole document preview.
    }
  }
  root.classList.add('hljs-ready');
}
