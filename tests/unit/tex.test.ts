import { describe, expect, it } from 'vitest';
import { normalizeTexDelimiters } from '../../src/app/lib/tex';

describe('normalizeTexDelimiters', () => {
  it('leaves dollar delimiters for pulldown-cmark untouched', () => {
    const source = 'Inline $a^2 + b^2 = c^2$.\n\n$$\n\\frac{a}{b}\n$$';
    expect(normalizeTexDelimiters(source)).toBe(source);
  });

  it('converts LaTeX backslash delimiters to dollar math', () => {
    expect(normalizeTexDelimiters('inline \\(x^2 + y^2\\) end')).toBe('inline $x^2 + y^2$ end');
    expect(normalizeTexDelimiters('\\[\n\\frac{a}{b}\n\\]')).toBe('$$\n\\frac{a}{b}\n$$');
    expect(normalizeTexDelimiters('\\(\\alpha_1 + \\beta_2\\)')).toBe('$\\alpha_1 + \\beta_2$');
  });

  it('never converts math-like text inside inline code or fenced blocks', () => {
    const inline = '`\\(x^2\\)` and `\\[y\\]`';
    expect(normalizeTexDelimiters(inline)).toBe(inline);
    const fenced = '```latex\n\\(x^2\\)\n\\[\ny\n\\]\n```\n';
    expect(normalizeTexDelimiters(fenced)).toBe(fenced);
    const tildeFence = '~~~\n\\(x\\)\n~~~\n\\(z\\)';
    expect(normalizeTexDelimiters(tildeFence)).toBe('~~~\n\\(x\\)\n~~~\n$z$');
  });

  it('keeps escaped backslashes and unmatched delimiters literal', () => {
    expect(normalizeTexDelimiters('A \\\\(not math\\\\) B')).toBe('A \\\\(not math\\\\) B');
    expect(normalizeTexDelimiters('unclosed \\(x + y')).toBe('unclosed \\(x + y');
    expect(normalizeTexDelimiters('empty \\(\\) stays')).toBe('empty \\(\\) stays');
  });

  it('handles multiple formulas and surrounding Markdown', () => {
    const source = '**bold** \\(a\\)\n\n`code \\(b\\)`\n\n\\[c\\]\n\n\\(d\\)';
    const expected = '**bold** $a$\n\n`code \\(b\\)`\n\n$$c$$\n\n$d$';
    expect(normalizeTexDelimiters(source)).toBe(expected);
  });

  it('trims inner whitespace on dollar math (the common export style)', () => {
    expect(normalizeTexDelimiters('(\\(\\alpha \\)为实数)')).toBe('($\\alpha$为实数)');
    expect(normalizeTexDelimiters('($\\alpha $为实数)')).toBe('($\\alpha$为实数)');
    expect(normalizeTexDelimiters('$ \\alpha + \\beta $')).toBe('$\\alpha + \\beta$');
    // Display math ($$...$$) already tolerates padding in pulldown-cmark and is left as-is.
    expect(normalizeTexDelimiters('$$ \\frac{a}{b} $$')).toBe('$$ \\frac{a}{b} $$');
    expect(normalizeTexDelimiters('$ x $ and $E = mc^2 $')).toBe('$x$ and $E = mc^2$');
  });

  it('does not rewrite currency-looking amounts or padded prose', () => {
    expect(normalizeTexDelimiters('It costs $ 5 and $ 10.')).toBe('It costs $ 5 and $ 10.');
    expect(normalizeTexDelimiters('$5 and $10')).toBe('$5 and $10');
    expect(normalizeTexDelimiters('$ USD $')).toBe('$ USD $');
  });

  it('trims dollar padding outside code but not inside code', () => {
    expect(normalizeTexDelimiters('`$ x $` and $ \\alpha $')).toBe('`$ x $` and $\\alpha$');
    const fenced = '```\n$ x $\n```\n$ y $';
    expect(normalizeTexDelimiters(fenced)).toBe('```\n$ x $\n```\n$y$');
  });

  it('collapses blank lines inside $$ display blocks (common exported style)', () => {
    const source = '前文\n\n$$\n\ny^T=x^TA\n\n=something\n\n$$\n\n后文';
    expect(normalizeTexDelimiters(source)).toBe('前文\n\n$$\ny^T=x^TA\n=something\n$$\n\n后文');
    const inlineDisplay = '$$ \\frac{a}{b} $$';
    expect(normalizeTexDelimiters(inlineDisplay)).toBe(inlineDisplay);
  });

  it('does not collapse blank lines inside code blocks', () => {
    const fenced = '```\n$$\n\na=b\n\n$$\n```\n\n$$\n\nc=d\n\n$$';
    expect(normalizeTexDelimiters(fenced)).toBe('```\n$$\n\na=b\n\n$$\n```\n\n$$\nc=d\n$$');
    const inline = '`$$\n\nx\n\n$$`';
    expect(normalizeTexDelimiters(inline)).toBe(inline);
  });
});
