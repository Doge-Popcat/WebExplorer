import { useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { ChoiceDialogState, ConfirmDialogState, PromptDialogState } from '../types';
import { describeFsError } from '../workspace/fs';
import Modal from './Modal';

export function ConfirmDialog({ state, onClosed }: { state: ConfirmDialogState; onClosed: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);
  // The owning App unmounts this dialog after calling onConfirm/onCancel; this
  // internal state only guards against double clicks while work is in flight.
  if (closed) return null;
  async function confirm(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await state.onConfirm();
      setClosed(true);
      onClosed();
    } catch (reason) {
      setError(describeFsError(reason));
      setBusy(false);
    }
  }
  function cancel(): void {
    if (busy) return;
    state.onCancel?.();
    setClosed(true);
    onClosed();
  }
  return (
    <Modal
      title={state.title}
      onClose={cancel}
      size="sm"
      busy={busy}
      footer={
        <>
          {!state.hideCancel && (
            <button className="btn btn-ghost" onClick={cancel} disabled={busy}>{state.cancelLabel ?? '取消'}</button>
          )}
          <button
            className={`btn ${state.tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => void confirm()}
            disabled={busy}
          >
            {busy ? '处理中…' : state.confirmLabel}
          </button>
        </>
      }
    >
      <div className={`dialog-message ${state.tone === 'danger' ? 'is-danger' : ''}`}>
        {state.tone === 'danger' && <AlertTriangle size={20} />}
        <div>
          <p>{state.message}</p>
          {state.detail && <p className="dialog-detail">{state.detail}</p>}
        </div>
      </div>
      {error && <div className="dialog-error">{error}</div>}
    </Modal>
  );
}

export function ChoiceDialog({ state, onClosed }: { state: ChoiceDialogState; onClosed: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  async function choose(index: number): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await state.choices[index].onClick();
      setClosed(true);
      onClosed();
    } catch (reason) {
      setError(describeFsError(reason));
      setBusy(false);
    }
  }
  function cancel(): void {
    if (busy) return;
    state.onCancel();
    setClosed(true);
    onClosed();
  }
  return (
    <Modal
      title={state.title}
      onClose={cancel}
      size="sm"
      busy={busy}
      footer={
        <div className="dialog-choices">
          {state.choices.map((choice, index) => (
            <button
              key={choice.label}
              className={`btn ${choice.tone === 'primary' ? 'btn-primary' : choice.tone === 'danger' ? 'btn-danger' : 'btn-ghost'}`}
              onClick={() => void choose(index)}
              disabled={busy}
            >
              {choice.label}
            </button>
          ))}
        </div>
      }
    >
      <div className="dialog-message"><div><p>{state.message}</p></div></div>
      {error && <div className="dialog-error">{error}</div>}
    </Modal>
  );
}

export function PromptDialog({ state, onClosed }: { state: PromptDialogState; onClosed: () => void }) {
  const [value, setValue] = useState(state.initialValue ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);
  if (closed) return null;

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const invalid = state.validate?.(value) ?? null;
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await state.onSubmit(value);
      setClosed(true);
      onClosed();
    } catch (reason) {
      setError(describeFsError(reason));
      setBusy(false);
    }
  }

  function cancel(): void {
    if (busy) return;
    setClosed(true);
    onClosed();
  }

  return (
    <Modal
      title={state.title}
      onClose={cancel}
      size="sm"
      busy={busy}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={cancel} disabled={busy}>取消</button>
          <button type="submit" form="folio-prompt-form" className="btn btn-primary" disabled={busy}>
            {busy ? '处理中…' : state.confirmLabel ?? '确定'}
          </button>
        </>
      }
    >
      <form id="folio-prompt-form" onSubmit={(event) => void submit(event)}>
        {state.description && <p className="prompt-description">{state.description}</p>}
        <label className="field-label" htmlFor="folio-prompt-input">名称</label>
        <input
          id="folio-prompt-input"
          className="text-input"
          value={value}
          placeholder={state.placeholder}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          autoFocus
          onFocus={(event) => {
            const dot = event.currentTarget.value.lastIndexOf('.');
            if (dot > 0) event.currentTarget.setSelectionRange(0, dot);
            else event.currentTarget.select();
          }}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError('');
          }}
        />
        {error && <div className="dialog-error">{error}</div>}
      </form>
    </Modal>
  );
}
