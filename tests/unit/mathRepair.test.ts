import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { mathRenderAttempts } from '../../src/app/lib/mathRepair';

function firstRender(latex: string, displayMode = false) {
  for (const attempt of mathRenderAttempts(latex, displayMode)) {
    try {
      const html = katex.renderToString(attempt.tex, {
        displayMode: attempt.displayMode,
        throwOnError: true,
        strict: 'ignore',
        trust: false,
        output: 'htmlAndMathml',
      });
      return { attempt, html };
    } catch {
      // Try the next repair candidate.
    }
  }
  return null;
}

describe('mathRenderAttempts', () => {
  it('uses the untouched valid formula first', () => {
    const result = firstRender('E = mc^2');
    expect(result).not.toBeNull();
    expect(result?.attempt.tex).toBe('E = mc^2');
    expect(result?.attempt.repaired).toBe(false);
    expect(result?.attempt.displayMode).toBe(false);
  });

  it('repairs an align environment used in inline math', () => {
    const latex = String.raw`\left\{ \begin{align} & x=\varphi (t) \\ & y=\psi (t) \\ \end{align} \right.`;
    const result = firstRender(latex);
    expect(result).not.toBeNull();
    expect(result?.attempt.displayMode).toBe(false);
    expect(result?.attempt.repaired).toBe(true);
    expect(result?.attempt.tex).toContain('\\begin{aligned}');
    expect(result?.attempt.tex).toContain('\\end{aligned}');
  });

  it('maps other display-only environments for inline use', () => {
    const gather = firstRender(String.raw`\begin{gather} a=b \\ c=d \end{gather}`);
    expect(gather?.attempt.tex).toContain('\\begin{gathered}');
    const alignat = firstRender(String.raw`\begin{alignat}{2} a&=b & c&=d \\ e&=f & g&=h \end{alignat}`);
    expect(alignat?.attempt.tex).toContain('\\begin{alignedat}{2}');
    expect(alignat?.attempt.displayMode).toBe(false);
    const equation = firstRender(String.raw`\begin{equation} x^2+y^2=1 \end{equation}`, false);
    expect(equation?.attempt.tex).toBe(' x^2+y^2=1 ');
  });

  it('renders an equation nested inside aligned for display rendering', () => {
    const latex = String.raw`\begin{aligned}
\begin{equation}
a^2+b^2=c^2
\end{equation}
\end{aligned}`;
    const result = firstRender(latex, true);
    expect(result).not.toBeNull();
    expect(result?.attempt.tex).toContain('\\begin{aligned}');
  });

  it('closes missing trailing braces from exported formulas', () => {
    const latex = String.raw`{{A_{i}}\bigcap {{A_j}}=\varnothing, \ne j ,\underset{i=1}{\overset{n}{\mathop {\bigcup }}}\,=\Omega`;
    const result = firstRender(latex);
    expect(result).not.toBeNull();
    expect(result?.attempt.repaired).toBe(true);
    expect(result?.attempt.displayMode).toBe(false);
    expect(result?.attempt.tex.endsWith('\\Omega}')).toBe(true);
  });

  it('wraps a bare operator after \\mathop (the reported formula)', () => {
    const latex = String.raw`{{A}_{i}}\bigcap {{A}_{j}}=\varnothing, i\ne j ,\underset{i=1}{\overset{n}{\mathop \bigcup }}\,=\Omega`;
    const result = firstRender(latex);
    expect(result).not.toBeNull();
    expect(result?.attempt.repaired).toBe(true);
    expect(result?.attempt.displayMode).toBe(false);
    expect(result?.attempt.tex).toContain('\\mathop{\\bigcup}');
    expect(result?.html).not.toContain('#cc0000');
  });

  it('does not treat escaped braces as open groups', () => {
    const result = firstRender(String.raw`\left\{ x \right\}`);
    expect(result).not.toBeNull();
    expect(result?.attempt.repaired).toBe(false);
  });

  it('returns no rendering for unrecoverable unknown commands', () => {
    expect(firstRender(String.raw`\notarealcommand{x}`)).toBeNull();
  });
});
