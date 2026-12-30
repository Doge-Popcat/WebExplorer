export interface MathRenderAttempt {
  tex: string;
  displayMode: boolean;
  repaired: boolean;
}

/**
 * KaTeX accepts some environments only in display mode
 * (`{align} can be used only in display mode`), while exports frequently put
 * `\begin{align}` inside inline `$...$`. Map them to their inline-safe variants.
 */
const INLINE_ENVIRONMENTS: Record<string, string> = {
  align: 'aligned',
  'align*': 'aligned',
  alignat: 'alignedat',
  'alignat*': 'alignedat',
  gather: 'gathered',
  'gather*': 'gathered',
  multline: 'gathered',
  'multline*': 'gathered',
  flalign: 'aligned',
  'flalign*': 'aligned',
  eqnarray: 'aligned',
  'eqnarray*': 'aligned',
  split: 'aligned',
};

function repairEnvironments(tex: string, displayMode: boolean): string {
  let result = tex;
  if (!displayMode) {
    result = result.replace(
      /\\(begin|end)\{(align\*?|alignat\*?|gather\*?|multline\*?|flalign\*?|eqnarray\*?|split)\}/g,
      (_match, which: string, environment: string) => `\\${which}{${INLINE_ENVIRONMENTS[environment] ?? environment}}`,
    );
  }
  // `equation` / `displaymath` are unsupported by KaTeX even in display mode;
  // when they wrap a formula (typical copy/paste export), unwrap the content.
  result = result
    .replace(/\\begin\{(?:equation\*?|displaymath)\}/g, '')
    .replace(/\\end\{(?:equation\*?|displaymath)\}/g, '');
  // KaTeX rejects a bare operator as \mathop's argument:
  // `\mathop \bigcup` → "Got function '\bigcup' with no arguments as argument
  // to '\mathop'". Wrap the single operator token in braces. Already-braced
  // forms (`\mathop{\bigcup}`) are untouched by the (?!\{) guard.
  result = result.replace(
    /\\mathop(?![A-Za-z])(\s*)(?!\{)(\\(?:[A-Za-z]+|.)|[^\s{}])/g,
    (_match, _spaces: string, operator: string) => `\\mathop{${operator}}`,
  );
  return result;
}

/** Append the missing close braces for a formula truncated/exported unbalanced. */
function closeBalancedBraces(tex: string): string {
  let depth = 0;
  for (let index = 0; index < tex.length; index += 1) {
    const char = tex[index];
    if (char === '\\') {
      index += 1; // skip escaped braces / command letters as a pair
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
  }
  return depth > 0 ? `${tex}${'}'.repeat(depth)}` : tex;
}

/**
 * Candidates in priority order. The first one is always the untouched source.
 * Extra candidates are only tried after KaTeX throws on the original.
 */
export function mathRenderAttempts(latex: string, displayMode: boolean): MathRenderAttempt[] {
  const attempts: MathRenderAttempt[] = [];
  const add = (tex: string, display: boolean, repaired: boolean): void => {
    if (!attempts.some((item) => item.tex === tex && item.displayMode === display)) {
      attempts.push({ tex, displayMode: display, repaired });
    }
  };
  add(latex, displayMode, false);
  const environmentSafe = repairEnvironments(latex, displayMode);
  add(environmentSafe, displayMode, environmentSafe !== latex);
  const braceSafe = closeBalancedBraces(latex);
  if (braceSafe !== latex) add(braceSafe, displayMode, true);
  const both = closeBalancedBraces(environmentSafe);
  if (both !== environmentSafe) add(both, displayMode, true);
  if (!displayMode) {
    // Last resort: display mode supports align/gather/alignat/split natively.
    // A block-level formula inside a paragraph is less pretty, but readable.
    add(latex, true, false);
    add(environmentSafe, true, environmentSafe !== latex);
    add(braceSafe, true, braceSafe !== latex);
    add(both, true, true);
  }
  return attempts;
}
