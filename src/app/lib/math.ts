import { mathRenderAttempts } from './mathRepair';

type KatexApi = typeof import('katex').default;

const MATH_SELECTOR = '.math.math-inline, .math.math-display';
let katexLoader: Promise<KatexApi> | null = null;

function loadKatex(): Promise<KatexApi> {
  if (!katexLoader) {
    katexLoader = (async () => {
      const [module] = await Promise.all([
        import('katex'),
        // Load KaTeX's CSS + local font files only when a document contains math.
        import('katex/dist/katex.min.css'),
      ]);
      return module.default;
    })().catch((error: unknown) => {
      katexLoader = null;
      throw error;
    });
  }
  return katexLoader;
}

/**
 * Renders pulldown-cmark's sanitized `.math.math-inline|display` placeholders
 * in place with KaTeX. No-op for documents without math; KaTeX itself is
 * lazy-loaded, and `trust:false` keeps \href / \htmlClass disabled.
 */
export async function renderMathElements(root: ParentNode | null): Promise<void> {
  if (!root) return;
  const placeholders = Array.from(root.querySelectorAll<HTMLElement>(MATH_SELECTOR));
  if (placeholders.length === 0) return;
  let katex: KatexApi;
  try {
    katex = await loadKatex();
  } catch (reason) {
    console.warn('[Folio Desk] KaTeX load failed; math source stays readable', reason);
    return;
  }
  for (const placeholder of placeholders) {
    // The Markdown source may have been replaced while the Katex chunk loaded.
    if (!placeholder.isConnected) continue;
    const source = placeholder.textContent ?? '';
    const displayMode = placeholder.classList.contains('math-display');
    try {
      let rendered = '';
      let firstError: unknown = null;
      let repaired: { displayMode: boolean; repaired: boolean } | null = null;
      for (const attempt of mathRenderAttempts(source, displayMode)) {
        try {
          rendered = katex.renderToString(attempt.tex, {
            displayMode: attempt.displayMode,
            throwOnError: true,
            strict: 'ignore',
            trust: false,
            output: 'htmlAndMathml',
          });
          repaired = attempt;
          break;
        } catch (reason) {
          if (firstError === null) firstError = reason;
        }
      }
      if (!repaired) {
        // Keep the readable red source for genuinely broken formulas instead
        // of letting one bad cell break the whole Markdown document.
        rendered = katex.renderToString(source, {
          displayMode,
          throwOnError: false,
          strict: 'ignore',
          trust: false,
          output: 'htmlAndMathml',
        });
        placeholder.classList.add('math-error');
        console.warn('[Folio Desk] KaTeX could not render a formula after repair attempts', firstError);
      }
      placeholder.innerHTML = rendered;
      placeholder.classList.add('math-rendered');
      if (repaired?.repaired) placeholder.classList.add('math-repaired');
      if (repaired && repaired.displayMode !== displayMode) placeholder.classList.add('math-display-fallback');
      placeholder.dataset.mathDisplay = (repaired?.displayMode ?? displayMode) ? 'block' : 'inline';
    } catch (reason) {
      placeholder.classList.add('math-error');
      console.warn('[Folio Desk] KaTeX render failed', reason);
    }
  }
}
