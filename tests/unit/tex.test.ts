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
});
