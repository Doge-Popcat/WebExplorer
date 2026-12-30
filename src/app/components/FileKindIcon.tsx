import {
  Braces,
  File,
  FileCode2,
  FileImage,
  FileQuestion,
  FileSpreadsheet,
  FileText,
  FileType2,
  Film,
  Globe2,
  Image as ImageIcon,
  Music,
  Presentation,
  type LucideIcon,
} from 'lucide-react';
import { classifyFile } from '../lib/fileKinds';

const ICONS: Record<string, { icon: LucideIcon; className: string }> = {
  markdown: { icon: FileText, className: 'kind-markdown' },
  html: { icon: Globe2, className: 'kind-html' },
  svg: { icon: ImageIcon, className: 'kind-image' },
  image: { icon: FileImage, className: 'kind-image' },
  video: { icon: Film, className: 'kind-video' },
  audio: { icon: Music, className: 'kind-video' },
  text: { icon: FileCode2, className: 'kind-code' },
  docx: { icon: FileType2, className: 'kind-docx' },
  xlsx: { icon: FileSpreadsheet, className: 'kind-xlsx' },
  pptx: { icon: Presentation, className: 'kind-pptx' },
  unsupported: { icon: FileQuestion, className: 'kind-other' },
};

export default function FileKindIcon({ name, size = 16 }: { name: string; size?: number }) {
  const kind = classifyFile(name);
  if (name.toLowerCase().endsWith('.json') || name.toLowerCase().endsWith('.xml') || name.toLowerCase().endsWith('.yaml') || name.toLowerCase().endsWith('.yml')) {
    return <Braces size={size} className="kind-code" />;
  }
  const config = ICONS[kind] ?? { icon: File, className: 'kind-other' };
  const Icon = config.icon;
  return <Icon size={size} className={config.className} />;
}
