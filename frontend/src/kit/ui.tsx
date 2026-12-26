import { ButtonHTMLAttributes, cloneElement, createContext, DragEvent, InputHTMLAttributes, ReactElement, ReactNode, SelectHTMLAttributes, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { ApiError } from './api';

/** An app with several languages plugs in here. By default words stay as written. */
let tr = (s: string) => s;
export const setTranslator = (fn: (s: string) => string) => { tr = fn; };
export const translate = (s: string) => tr(s);

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'plain' | 'quiet' | 'danger'; busy?: boolean };
export function Button({ kind = 'plain', busy, children, className = '', type = 'button', disabled, ...p }: BtnProps) {
  return <button type={type} className={`btn btn-${kind} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined} {...p}>{busy && <span className="spin" aria-hidden="true" />}{children}</button>;
}

/** Ties a label, hint and error to one control for screen readers. */
export function Field({ label, hint, error, children, className = '' }: { label: ReactNode; hint?: ReactNode; error?: string; children: ReactElement; className?: string }) {
  const id = useId(), described = [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ') || undefined;
  return <div className={`field ${className}`}>
    <label htmlFor={id}>{label}</label>
    {hint && <p className="hint" id={`${id}-h`}>{hint}</p>}
    {cloneElement(children, { id, 'aria-describedby': described, 'aria-invalid': error ? true : undefined })}
    {error && <p className="field-error" id={`${id}-e`}>{error}</p>}
  </div>;
}
type InProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { value: string; onChange: (v: string) => void; before?: string };
export function Input({ value, onChange, before, className = '', ...p }: InProps) {
  const el = <input className={`input ${className}`} value={value} onChange={(e) => onChange(e.target.value)} {...p} />;
  return before ? <span className="input-wrap"><span className="input-before" aria-hidden="true">{before}</span>{el}</span> : el;
}
type SelProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'> & { value: string; onChange: (v: string) => void; options: readonly (readonly [string, string])[]; placeholder?: string };
export function Select({ value, onChange, options, placeholder, ...p }: SelProps) {
  return <select className="input" value={value} onChange={(e) => onChange(e.target.value)} {...p}>{placeholder !== undefined && <option value="">{placeholder}</option>}{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
}
export function Check({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return <label className="check"><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{children}</span></label>;
}

export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info';
export function Notice({ tone = 'info', title, children, action }: { tone?: Tone; title?: string; children?: ReactNode; action?: ReactNode }) {
  return <div className={`notice tone-${tone}`} role={tone === 'bad' ? 'alert' : undefined}><div>{title && <strong>{title}</strong>}{children && <div>{children}</div>}</div>{action}</div>;
}
export const Status = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`status tone-${tone}`}>{children}</span>;

/** Shows after a short delay, so fast answers do not flash. */
export function Loading({ label = 'Loading' }: { label?: string }) {
  const [on, set] = useState(false);
  useEffect(() => { const t = setTimeout(() => set(true), 250); return () => clearTimeout(t); }, []);
  return <p className="loading" role="status">{on && <><span className="spin" aria-hidden="true" />{tr(label)}</>}</p>;
}
export const messageOf = (e: unknown) => e instanceof ApiError ? [...new Set(e.details?.length ? e.details : [e.message])].map(tr).join('. ') : tr('Something went wrong. Try again.');
export function Problem({ error }: { error: unknown }) { return error ? <Notice tone="bad">{messageOf(error)}</Notice> : null; }
export function Failure({ error, retry }: { error: unknown; retry?: () => void }) { return <Notice tone="bad" action={retry && <Button onClick={retry}>{tr('Try again')}</Button>}>{messageOf(error)}</Notice>; }
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) { return <div className="empty"><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>; }

/** One wrapper for the loading, error and ready states of a screen. Old data stays visible during a reload. */
export function Loaded<T>({ from, children, label }: { from: { data?: T; error?: unknown; loading: boolean; reload: () => void }; children: (d: T) => ReactNode; label?: string }) {
  if (from.error && from.data === undefined) return <Failure error={from.error} retry={from.reload} />;
  if (from.data === undefined) return <Loading label={label} />;
  return <>{from.error ? <Failure error={from.error} retry={from.reload} /> : null}{children(from.data)}</>;
}

/** Built on <dialog>, which gives focus trapping and Escape. */
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal?.(); if (!open && d.open) d.close(); }, [open]);
  if (!open) return null;
  return <dialog ref={ref} className={wide ? 'dialog wide' : 'dialog'} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="dialog-body"><header><h2 id={id}>{title}</h2><Button kind="quiet" onClick={onClose} >{tr('Close')}</Button></header>{children}</div>
  </dialog>;
}

const ToastCtx = createContext<(m: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [m, set] = useState<{ id: number; text: string }>();
  const show = useCallback((text: string) => set({ id: Date.now(), text }), []);
  useEffect(() => { if (!m) return; const t = setTimeout(() => set(undefined), 5000); return () => clearTimeout(t); }, [m]);
  return <ToastCtx.Provider value={show}>{children}<div className="toast-area" role="status" aria-live="polite">{m && <p key={m.id} className="toast">{m.text}</p>}</div></ToastCtx.Provider>;
}

export function FileDrop({ accept, onFile, busy, label, hint, capture }: { accept: string; onFile: (f: File) => void; busy?: boolean; label: string; hint?: string; capture?: boolean }) {
  const [over, set] = useState(false), input = useRef<HTMLInputElement>(null);
  const drop = (e: DragEvent) => { e.preventDefault(); set(false); const f = e.dataTransfer.files[0]; if (f && !busy) onFile(f); };
  return <label className={`drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); set(true); }} onDragLeave={() => set(false)} onDrop={drop}>
    <input ref={input} type="file" accept={accept} disabled={busy} {...(capture ? { capture: 'environment' as const } : {})} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
    <span className="drop-label">{busy ? <><span className="spin" aria-hidden="true" /> {tr('Uploading')}</> : label}</span>{hint && <span className="hint">{hint}</span>}
  </label>;
}
export function Pager({ page, total, per = 50, onPage }: { page: number; total: number; per?: number; onPage: (p: number) => void }) {
  const last = Math.max(1, Math.ceil(total / per));
  if (last === 1) return null;
  return <nav className="pager" aria-label="Pages"><Button disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button><span>Page {page} of {last}</span><Button disabled={page >= last} onClick={() => onPage(page + 1)}>Next</Button></nav>;
}
/** A signed file link lasts five minutes, so it is fetched on click. The tab opens first or the browser blocks it. */
export async function openSigned(get: () => Promise<{ url: string }>) {
  const tab = window.open('', '_blank');
  try { const { url } = await get(); if (tab) { tab.opener = null; tab.location.href = url; } else window.location.href = url; } catch (e) { tab?.close(); throw e; }
}
