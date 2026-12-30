import { Download, FileQuestion } from 'lucide-react';
import type { OpenTab } from '../types';
import { describeFsError, downloadFile } from '../workspace/fs';

interface Props {
  tab: OpenTab;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export default function UnsupportedViewer({ tab, onNotify }: Props) {
  async function download(): Promise<void> {
    try {
      const file = tab.file ?? (await tab.handle.getFile());
      downloadFile(file, tab.name);
    } catch (error) {
      onNotify(describeFsError(error), 'error');
    }
  }

  return (
    <div className="unsupported-viewer">
      <div className="unsupported-icon"><FileQuestion size={42} /></div>
      <h2>这个文件暂时无法在 Folio Desk 中预览</h2>
      <p>
        {tab.unavailableReason ??
          '它是二进制格式，或其扩展名不在已知的文本、图片、音视频、Office 类型中。为避免把二进制内容当作文本保存而损坏文件，Folio Desk 不会自动编辑它。'}
      </p>
      <button className="btn btn-primary" onClick={() => void download()}><Download size={16} /> 下载副本</button>
      <code>{tab.path}</code>
    </div>
  );
}
