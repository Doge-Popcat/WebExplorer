import { Component, Suspense, lazy, type ErrorInfo, type ReactNode } from 'react';
import type { Settings } from '../../shared/settings';
import type { OfficeDraft, OpenTab } from '../types';

const TextViewer = lazy(() => import('./TextViewer'));
const DataViewer = lazy(() => import('./DataViewer'));
const MarkdownViewer = lazy(() => import('./MarkdownViewer'));
const HtmlViewer = lazy(() => import('./HtmlViewer'));
const ImageViewer = lazy(() => import('./ImageViewer'));
const MediaViewer = lazy(() => import('./MediaViewer'));
const DocxViewer = lazy(() => import('./DocxViewer'));
const XlsxViewer = lazy(() => import('./XlsxViewer'));
const PptxViewer = lazy(() => import('./PptxViewer'));
const PdfViewer = lazy(() => import('./PdfViewer'));
const NotebookViewer = lazy(() => import('./NotebookViewer'));
const UnsupportedViewer = lazy(() => import('./UnsupportedViewer'));

class ViewerErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[Folio Desk] viewer crashed', error, info.componentStack);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="viewer-error-box">
          <strong>这个查看器遇到了未预期的问题</strong>
          <p>{this.state.error.message}</p>
          <p className="dialog-detail">你的磁盘文件没有被修改。关闭该标签后重新打开，或切换查看模式再试。</p>
        </div>
      );
    }
    return this.props.children;
  }
}

interface Props {
  tab: OpenTab;
  workspaceHandle: FileSystemDirectoryHandle;
  settings: Settings;
  resolvedTheme: 'light' | 'dark';
  onTextChange: (value: string) => void;
  onDraftChange: (draft: OfficeDraft, dirty: boolean) => void;
  onOpenLink: (path: string) => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

function ViewerLoading({ label }: { label: string }) {
  return <div className="viewer-loading"><span className="spinner" /> 正在按需加载{label}…</div>;
}

export default function ViewerHost({
  tab,
  workspaceHandle,
  settings,
  resolvedTheme,
  onTextChange,
  onDraftChange,
  onOpenLink,
  onNotify,
}: Props) {
  const key = `${tab.id}:${tab.kind}:${tab.mode}`;
  let viewer: ReactNode;
  if (tab.unavailableReason || tab.kind === 'unsupported') {
    viewer = <UnsupportedViewer tab={tab} onNotify={onNotify} />;
  } else {
    switch (tab.kind) {
      case 'markdown':
        viewer = tab.mode === 'edit'
          ? <TextViewer tabId={tab.id} name={tab.name} value={tab.text ?? ''} settings={settings} resolvedTheme={resolvedTheme} onChange={onTextChange} />
          : <MarkdownViewer tab={tab} workspaceHandle={workspaceHandle} settings={settings} onOpenLink={onOpenLink} onNotify={onNotify} />;
        break;
      case 'html':
        viewer = tab.mode === 'edit'
          ? <TextViewer tabId={tab.id} name={tab.name} value={tab.text ?? ''} settings={settings} resolvedTheme={resolvedTheme} onChange={onTextChange} />
          : <HtmlViewer tab={tab} workspaceHandle={workspaceHandle} scriptsEnabled={settings.htmlScripts} />;
        break;
      case 'svg':
        viewer = tab.mode === 'edit'
          ? <TextViewer tabId={tab.id} name={tab.name} value={tab.text ?? ''} settings={settings} resolvedTheme={resolvedTheme} onChange={onTextChange} />
          : <ImageViewer tab={tab} />;
        break;
      case 'image':
        viewer = <ImageViewer tab={tab} />;
        break;
      case 'video':
      case 'audio':
        viewer = <MediaViewer tab={tab} autoplay={settings.videoAutoplay} />;
        break;
      case 'text':
        viewer = <TextViewer tabId={tab.id} name={tab.name} value={tab.text ?? ''} settings={settings} resolvedTheme={resolvedTheme} onChange={onTextChange} />;
        break;
      case 'data':
        viewer = tab.mode === 'edit'
          ? <TextViewer tabId={tab.id} name={tab.name} value={tab.text ?? ''} settings={settings} resolvedTheme={resolvedTheme} onChange={onTextChange} />
          : <DataViewer tab={tab} />;
        break;
      case 'pdf':
        viewer = <PdfViewer tab={tab} />;
        break;
      case 'notebook':
        viewer = tab.mode === 'edit'
          ? <TextViewer tabId={tab.id} name={tab.name} value={tab.text ?? ''} settings={settings} resolvedTheme={resolvedTheme} onChange={onTextChange} />
          : <NotebookViewer tab={tab} settings={settings} />;
        break;
      case 'docx':
        viewer = <DocxViewer tab={tab} mode={tab.mode} onDraftChange={onDraftChange} />;
        break;
      case 'xlsx':
        viewer = <XlsxViewer tab={tab} mode={tab.mode} onDraftChange={onDraftChange} />;
        break;
      case 'pptx':
        viewer = <PptxViewer tab={tab} mode={tab.mode} onDraftChange={onDraftChange} />;
        break;
      default:
        viewer = <UnsupportedViewer tab={tab} onNotify={onNotify} />;
    }
  }

  return (
    <ViewerErrorBoundary key={key}>
      <Suspense fallback={<ViewerLoading label="查看器" />}>{viewer}</Suspense>
    </ViewerErrorBoundary>
  );
}
