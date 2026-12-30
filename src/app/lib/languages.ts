import type { Extension } from '@codemirror/state';

export type LanguageKey =
  | 'javascript' | 'jsx' | 'typescript' | 'tsx'
  | 'html' | 'css' | 'json' | 'markdown' | 'python'
  | 'xml' | 'cpp' | 'java' | 'rust' | 'sql' | 'yaml'
  | 'shell' | 'powershell' | 'toml' | 'plaintext';

/**
 * Each language lives in its own dynamic import so opening a file never pulls
 * in the rest of the language packages.
 */
export async function loadLanguageExtension(key: string): Promise<Extension | null> {
  switch (key as LanguageKey) {
    case 'javascript': {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript({ jsx: false, typescript: false });
    }
    case 'jsx': {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript({ jsx: true, typescript: false });
    }
    case 'typescript': {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript({ jsx: false, typescript: true });
    }
    case 'tsx': {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript({ jsx: true, typescript: true });
    }
    case 'html': {
      const { html } = await import('@codemirror/lang-html');
      return html();
    }
    case 'css': {
      const { css } = await import('@codemirror/lang-css');
      return css();
    }
    case 'json': {
      const { json } = await import('@codemirror/lang-json');
      return json();
    }
    case 'markdown': {
      const { markdown } = await import('@codemirror/lang-markdown');
      return markdown();
    }
    case 'python': {
      const { python } = await import('@codemirror/lang-python');
      return python();
    }
    case 'xml': {
      const { xml } = await import('@codemirror/lang-xml');
      return xml();
    }
    case 'cpp': {
      const { cpp } = await import('@codemirror/lang-cpp');
      return cpp();
    }
    case 'java': {
      const { java } = await import('@codemirror/lang-java');
      return java();
    }
    case 'rust': {
      const { rust } = await import('@codemirror/lang-rust');
      return rust();
    }
    case 'sql': {
      const { sql } = await import('@codemirror/lang-sql');
      return sql();
    }
    case 'yaml': {
      const { yaml } = await import('@codemirror/lang-yaml');
      return yaml();
    }
    case 'shell':
    case 'powershell':
    case 'toml': {
      const { StreamLanguage } = await import('@codemirror/language');
      if (key === 'shell') {
        const { shell } = await import('@codemirror/legacy-modes/mode/shell');
        return StreamLanguage.define(shell);
      }
      if (key === 'powershell') {
        const { powerShell } = await import('@codemirror/legacy-modes/mode/powershell');
        return StreamLanguage.define(powerShell);
      }
      const { toml } = await import('@codemirror/legacy-modes/mode/toml');
      return StreamLanguage.define(toml);
    }
    default:
      return null;
  }
}
