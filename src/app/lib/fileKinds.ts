import { extname } from './path';

export type FileKind =
  | 'markdown'
  | 'html'
  | 'svg'
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'notebook'
  | 'data'
  | 'text'
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'unsupported';

export type ViewMode = 'read' | 'edit';

export const MARKDOWN_EXTENSIONS = new Set(['md', 'markdown', 'mdown', 'mkd', 'mkdn']);
export const IMAGE_EXTENSIONS = new Set(['png', 'apng', 'jpg', 'jpeg', 'jfif', 'jpe', 'pjp', 'gif', 'webp', 'bmp', 'ico', 'avif']);
export const VIDEO_EXTENSIONS = new Set(['mp4', 'm4v', 'webm', 'ogv', 'mov', 'mkv', 'avi', 'wmv', 'flv', 'mpg', 'mpeg']);
export const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus']);
/** Structured data/config text gets a read-only reader first; source editing stays one click away. */
export const DATA_EXTENSIONS = new Set([
  'csv', 'tsv', 'json', 'jsonc', 'json5', 'ndjson', 'jsonl',
  'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'properties', 'env',
  'xml', 'xsd', 'xsl', 'plist',
]);

export const TEXT_EXTENSIONS = new Set([
  'txt', 'text', 'log', 'csv', 'tsv', 'md', 'markdown', 'mdown', 'mkd', 'mkdn', 'ipynb',
  'html', 'htm', 'xhtml', 'css', 'scss', 'less', 'styl',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx', 'vue', 'svelte',
  'json', 'jsonc', 'json5', 'xml', 'xsd', 'xsl', 'svg', 'plist',
  'py', 'pyw', 'pyi', 'c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'hh', 'hxx',
  'java', 'kt', 'kts', 'rs', 'go', 'rb', 'php', 'cs', 'swift', 'lua', 'r', 'pl',
  'sh', 'bash', 'zsh', 'fish', 'ps1', 'psm1', 'bat', 'cmd',
  'sql', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'properties', 'env',
  'dockerfile', 'gitignore', 'gitattributes', 'editorconfig', 'makefile', 'cmake', 'gradle',
  'tex', 'bib', 'rst', 'adoc', 'org',
]);

const SPECIAL_TEXT_NAMES = new Set([
  'dockerfile', 'makefile', 'license', 'licence', 'readme', 'changelog', 'gemfile',
  'rakefile', 'procfile', '.gitignore', '.gitattributes', '.editorconfig', '.env',
]);

const IMAGE = IMAGE_EXTENSIONS;

export function classifyFile(name: string): FileKind {
  const lower = name.toLowerCase();
  const ext = extname(name);
  if (SPECIAL_TEXT_NAMES.has(lower)) return ext === 'md' ? 'markdown' : 'text';
  if (MARKDOWN_EXTENSIONS.has(ext)) return 'markdown';
  if (ext === 'html' || ext === 'htm' || ext === 'xhtml') return 'html';
  if (ext === 'svg') return 'svg';
  if (IMAGE.has(ext)) return 'image';
  if (ext === 'docx') return 'docx';
  if (ext === 'xlsx') return 'xlsx';
  if (ext === 'pptx') return 'pptx';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'ipynb') return 'notebook';
  if (DATA_EXTENSIONS.has(ext)) return 'data';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (AUDIO_EXTENSIONS.has(ext)) return 'audio';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  return 'unsupported';
}

export function defaultMode(kind: FileKind): ViewMode {
  return kind === 'text' ? 'edit' : 'read';
}

export function canToggleMode(kind: FileKind): boolean {
  return ['markdown', 'html', 'svg', 'notebook', 'data', 'docx', 'xlsx', 'pptx'].includes(kind);
}

export function isMarkdownOrHtmlOrSvg(kind: FileKind): boolean {
  return kind === 'markdown' || kind === 'html' || kind === 'svg';
}

export function isOfficeKind(kind: FileKind): boolean {
  return kind === 'docx' || kind === 'xlsx' || kind === 'pptx';
}

/** Map file names to a CodeMirror language loader key. */
export function languageKey(name: string): string {
  const base = name.toLowerCase();
  const ext = extname(name);
  if (base === 'dockerfile' || base.endsWith('.dockerfile')) return 'dockerfile';
  if (base === 'makefile' || ext === 'mk') return 'shell';
  if (['sh', 'bash', 'zsh', 'fish'].includes(ext)) return 'shell';
  if (['js', 'mjs', 'cjs'].includes(ext)) return 'javascript';
  if (ext === 'jsx') return 'jsx';
  if (['ts', 'mts', 'cts'].includes(ext)) return 'typescript';
  if (ext === 'tsx') return 'tsx';
  if (['html', 'htm', 'xhtml', 'vue', 'svelte'].includes(ext)) return 'html';
  if (['css', 'scss', 'less'].includes(ext)) return 'css';
  if (['json', 'jsonc', 'json5', 'ipynb'].includes(ext)) return 'json';
  if (['md', 'markdown', 'mdown', 'mkd', 'mkdn'].includes(ext)) return 'markdown';
  if (['py', 'pyw', 'pyi'].includes(ext)) return 'python';
  if (['xml', 'xsd', 'xsl', 'svg', 'plist', 'xhtml'].includes(ext)) return 'xml';
  if (['c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'hh', 'hxx'].includes(ext)) return 'cpp';
  if (ext === 'java') return 'java';
  if (ext === 'rs') return 'rust';
  if (ext === 'sql') return 'sql';
  if (['yaml', 'yml'].includes(ext)) return 'yaml';
  if (['ps1', 'psm1', 'bat', 'cmd'].includes(ext)) return 'powershell';
  if (['go', 'kotlin', 'kt', 'kts'].includes(ext)) return ext === 'kt' || ext === 'kts' ? 'kotlin' : 'go';
  if (ext === 'toml') return 'toml';
  return 'plaintext';
}

export function describeKind(kind: FileKind): string {
  const labels: Record<FileKind, string> = {
    markdown: 'Markdown',
    html: 'HTML',
    svg: 'SVG 矢量图',
    image: '图片',
    video: '视频',
    audio: '音频',
    pdf: 'PDF 文档',
    notebook: 'Jupyter Notebook',
    data: '数据 / 配置',
    text: '文本 / 代码',
    docx: 'Word 文档',
    xlsx: 'Excel 工作簿',
    pptx: '演示文稿',
    unsupported: '未支持的文件',
  };
  return labels[kind];
}
