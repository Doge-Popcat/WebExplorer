import { useEffect, useRef, useState } from 'react';
import { EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete';
import {
  HighlightStyle,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import type { Settings } from '../../shared/settings';
import { languageKey } from '../lib/fileKinds';
import { loadLanguageExtension } from '../lib/languages';

interface Props {
  tabId: string;
  name: string;
  value: string;
  settings: Settings;
  resolvedTheme: 'light' | 'dark';
  onChange: (value: string) => void;
}

const folioHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.definitionKeyword, t.moduleKeyword, t.controlKeyword, t.operatorKeyword], color: 'var(--syn-keyword)' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: 'var(--syn-comment)', fontStyle: 'italic' },
  { tag: [t.string, t.character, t.attributeValue, t.docString], color: 'var(--syn-string)' },
  { tag: [t.regexp, t.escape, t.special(t.string)], color: 'var(--syn-string)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--syn-number)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: 'var(--syn-function)' },
  { tag: [t.typeName, t.className, t.namespace], color: 'var(--syn-type)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--syn-property)' },
  { tag: [t.tagName], color: 'var(--syn-tag)' },
  { tag: [t.operator, t.punctuation, t.bracket, t.angleBracket, t.squareBracket, t.paren, t.brace], color: 'var(--syn-punctuation)' },
  { tag: [t.heading, t.heading1, t.heading2, t.heading3, t.heading4], color: 'var(--syn-keyword)', fontWeight: '650' },
  { tag: [t.link, t.url], color: 'var(--syn-link)', textDecoration: 'underline' },
  { tag: [t.emphasis], fontStyle: 'italic' },
  { tag: [t.strong], fontWeight: '650' },
  { tag: [t.meta, t.annotation], color: 'var(--syn-comment)' },
  { tag: [t.invalid], color: 'var(--danger)' },
]);

function editorTheme(dark: boolean): Extension {
  return EditorView.theme(
    {
      '&': {
        height: '100%',
        color: 'var(--editor-fg)',
        backgroundColor: 'var(--editor-bg)',
        fontSize: 'var(--editor-font-size)',
      },
      '&.cm-focused': { outline: 'none' },
      '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.68', overflow: 'auto' },
      '.cm-content': { caretColor: 'var(--accent)', padding: '18px 0 50vh' },
      '.cm-line': { padding: '0 18px' },
      '.cm-gutters': {
        backgroundColor: 'var(--editor-bg)',
        color: 'var(--text-faint)',
        border: 'none',
        paddingLeft: '10px',
      },
      '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 6px', minWidth: '28px' },
      '.cm-activeLine': { backgroundColor: 'var(--editor-active-line)' },
      '.cm-activeLineGutter': { backgroundColor: 'var(--editor-active-line)', color: 'var(--text)' },
      '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)' },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
        backgroundColor: 'var(--editor-selection)',
      },
      '.cm-panels': {
        backgroundColor: 'var(--surface-2)',
        color: 'var(--text)',
        borderColor: 'var(--border)',
      },
      '.cm-panels input, .cm-panels button': { font: 'inherit' },
      '.cm-textfield': {
        backgroundColor: 'var(--surface)',
        color: 'var(--text)',
        border: '1px solid var(--border-strong)',
        borderRadius: '6px',
        padding: '3px 8px',
      },
      '.cm-button': {
        backgroundImage: 'none',
        backgroundColor: 'var(--surface-3)',
        color: 'var(--text)',
        border: '1px solid var(--border)',
        borderRadius: '6px',
      },
      '.cm-searchMatch': { backgroundColor: 'var(--warning-soft)', outline: '1px solid var(--warning)' },
      '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'var(--accent-soft)' },
      '.cm-tooltip': {
        backgroundColor: 'var(--surface-2)',
        border: '1px solid var(--border)',
        color: 'var(--text)',
        borderRadius: '8px',
      },
      '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: 'var(--accent)',
        color: 'white',
      },
      '.cm-foldPlaceholder': { backgroundColor: 'var(--surface-3)', border: 'none', color: 'var(--text-muted)' },
    },
    { dark },
  );
}

/** CodeMirror 6 view. It intentionally reads the initial text once; a tab gets a fresh instance. */
export default function TextViewer({
  name,
  value,
  settings,
  resolvedTheme,
  onChange,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  valueRef.current = value;
  onChangeRef.current = onChange;
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    let view: EditorView | null = null;
    setStatus('loading');
    setError('');
    (async () => {
      try {
        const lang = await loadLanguageExtension(languageKey(name));
        if (cancelled || !hostRef.current) return;
        const extensions: Extension[] = [
          highlightSpecialChars(),
          drawSelection(),
          dropCursor(),
          EditorState.allowMultipleSelections.of(true),
          EditorState.tabSize.of(settings.tabSize),
          indentUnit.of(' '.repeat(settings.tabSize)),
          history(),
          indentOnInput(),
          bracketMatching(),
          syntaxHighlighting(folioHighlightStyle),
          rectangularSelection(),
          keymap.of([
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...searchKeymap,
            ...historyKeymap,
            ...foldKeymap,
            ...completionKeymap,
            indentWithTab,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString());
          }),
          editorTheme(resolvedTheme === 'dark'),
        ];
        if (settings.lineNumbers) extensions.push(lineNumbers());
        if (settings.highlightActiveLine) {
          extensions.push(highlightActiveLine(), highlightActiveLineGutter());
        }
        if (settings.wordWrap) extensions.push(EditorView.lineWrapping);
        if (settings.closeBrackets) extensions.push(closeBrackets(), autocompletion());
        if (lang) extensions.push(lang);
        extensions.push(foldGutter(), highlightSelectionMatches());
        view = new EditorView({
          state: EditorState.create({ doc: valueRef.current, extensions }),
          parent: hostRef.current,
        });
        setStatus('ready');
      } catch (reason) {
        if (!cancelled) {
          setStatus('error');
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      }
    })();
    return () => {
      cancelled = true;
      view?.destroy();
    };
  }, [
    name,
    settings.tabSize,
    settings.lineNumbers,
    settings.highlightActiveLine,
    settings.wordWrap,
    settings.closeBrackets,
    resolvedTheme,
  ]);

  return (
    <div className="text-viewer">
      <div ref={hostRef} className="editor-host" aria-label={`编辑 ${name}`} />
      {status === 'loading' && <div className="viewer-overlay-note">正在按需加载语言支持…</div>}
      {status === 'error' && (
        <div className="viewer-error-box">
          <strong>编辑器加载失败</strong>
          <p>{error}</p>
        </div>
      )}
    </div>
  );
}
