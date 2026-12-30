import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  busy?: boolean;
}

export default function Modal({ title, onClose, children, footer, size = 'md', busy = false }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  onCloseRef.current = onClose;
  busyRef.current = busy;
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !busyRef.current) {
        event.stopPropagation();
        onCloseRef.current();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    const previous = document.activeElement as HTMLElement | null;
    // Focus the body content first, not the header close button. The timer is
    // deliberately only run on mount so typing in settings never loses focus.
    window.setTimeout(() => {
      const preferred =
        panelRef.current?.querySelector<HTMLElement>('.modal-body input:not([disabled]), .modal-body textarea:not([disabled]), .modal-body select:not([disabled])') ??
        panelRef.current?.querySelector<HTMLElement>('.modal-footer button:not([disabled])') ??
        panelRef.current?.querySelector<HTMLElement>('button:not([disabled])');
      preferred?.focus();
    }, 0);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previous?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div ref={panelRef} className={`modal-panel modal-${size}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-header">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="关闭" onClick={onClose} disabled={busy}><X size={18} /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
