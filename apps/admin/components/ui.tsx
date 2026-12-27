'use client';

import React, { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, Loader2, Search, X, type LucideIcon } from 'lucide-react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-soft';
export function Button({
  children, variant = 'primary', size, loading = false, icon: Icon, className = '', type = 'button', disabled, ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'lg'; loading?: boolean; icon?: LucideIcon }) {
  return (
    <button type={type} className={`btn btn-${variant} ${size ? `btn-${size}` : ''} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 size={16} className="spin" aria-hidden /> : Icon ? <Icon size={16} aria-hidden /> : null}
      {children}
    </button>
  );
}

type FieldProps = {
  label?: string; hint?: string; error?: string | null; required?: boolean; children: React.ReactNode; className?: string; htmlFor?: string;
};
export function Field({ label, hint, error, required, children, className = '', htmlFor }: FieldProps) {
  return (
    <div className={`field ${className}`}>
      {label ? <label className="field-label" htmlFor={htmlFor}>{label}{required ? <span aria-hidden> *</span> : null}</label> : null}
      {children}
      {error ? <span className="field-error" role="alert"><AlertTriangle size={13} aria-hidden /> {error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; inputSize?: 'sm' }>(
  function Input({ className = '', invalid, inputSize, ...rest }, ref) {
    return <input ref={ref} className={`input ${inputSize === 'sm' ? 'input-sm' : ''} ${invalid ? 'invalid' : ''} ${className}`} aria-invalid={invalid || undefined} {...rest} />;
  },
);

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function Textarea({ className = '', invalid, ...rest }, ref) {
    return <textarea ref={ref} className={`textarea ${invalid ? 'invalid' : ''} ${className}`} aria-invalid={invalid || undefined} {...rest} />;
  },
);

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean; selectSize?: 'sm' }>(
  function Select({ className = '', invalid, selectSize, children, ...rest }, ref) {
    return <select ref={ref} className={`select ${selectSize === 'sm' ? 'input-sm' : ''} ${invalid ? 'invalid' : ''} ${className}`} aria-invalid={invalid || undefined} {...rest}>{children}</select>;
  },
);

export function SearchInput({ value, onChange, placeholder = 'Pesquisar…' }: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  return (
    <div className="search-box">
      <Search size={16} aria-hidden />
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export function Badge({ children, tone = 'neutral', icon: Icon }: { children: React.ReactNode; tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info'; icon?: LucideIcon }) {
  return <span className={`badge badge-${tone}`}>{Icon ? <Icon size={12} aria-hidden /> : null}{children}</span>;
}

export function Modal({
  open, onClose, title, description, children, footer, size = 'md', closeOnBackdrop = true,
}: {
  open: boolean; onClose: () => void; title: string; description?: string; children: React.ReactNode; footer?: React.ReactNode;
  size?: 'md' | 'lg' | 'xl'; closeOnBackdrop?: boolean;
}) {
  const titleId = useId();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previous; };
  }, [open, onClose]);
  if (!open || !mounted) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (closeOnBackdrop && e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${size === 'lg' ? 'modal-lg' : size === 'xl' ? 'modal-xl' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title" id={titleId}>{title}</h2>
            {description ? <p className="modal-desc">{description}</p> : null}
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open, onClose, onConfirm, title, message, confirmLabel = 'Confirmar', tone = 'danger', loading = false,
}: {
  open: boolean; onClose: () => void; onConfirm: () => void | Promise<void>; title: string; message: React.ReactNode;
  confirmLabel?: string; tone?: 'danger' | 'primary'; loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} footer={(
      <>
        <Button variant="secondary" onClick={onClose} disabled={loading}>Cancelar</Button>
        <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={loading} onClick={() => void onConfirm()}>{confirmLabel}</Button>
      </>
    )}>
      <div className={`alert alert-${tone === 'danger' ? 'warning' : 'info'}`}><AlertTriangle size={18} /><div>{message}</div></div>
    </Modal>
  );
}

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon size={24} /></div>
      <div className="empty-title">{title}</div>
      {description ? <p className="empty-desc">{description}</p> : null}
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="header-actions">{actions}</div> : null}
    </header>
  );
}

export function Skeleton({ width, height = 16, radius, style }: { width?: number | string; height?: number | string; radius?: number; style?: React.CSSProperties }) {
  return <div className="skeleton" style={{ width: width ?? '100%', height, borderRadius: radius, ...style }} aria-hidden />;
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <Loader2 size={size} className="spin" aria-hidden style={{ color: 'var(--color-primary)' }} />;
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  return (
    <div className="toggle-row">
      <div>
        <div className="strong" style={{ fontSize: 14 }}>{label}</div>
        {description ? <div className="small muted" style={{ marginTop: 2 }}>{description}</div> : null}
      </div>
      <label className="switch">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} aria-label={label} />
        <span className="switch-track" />
      </label>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: Array<{ id: T; label: string; icon?: LucideIcon; count?: number }>; value: T; onChange: (id: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(({ id, label, icon: Icon, count }) => (
        <button key={id} role="tab" aria-selected={value === id} className={`tab ${value === id ? 'active' : ''}`} onClick={() => onChange(id)}>
          {Icon ? <Icon size={15} /> : null}{label}{count != null ? <span className="badge badge-neutral">{count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'success' | 'warning' | 'error'; children: React.ReactNode }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'error' || tone === 'warning' ? AlertTriangle : Info;
  return <div className={`alert alert-${tone}`} role={tone === 'error' ? 'alert' : undefined}><Icon size={17} />{children}</div>;
}

export function statusTone(status: string): 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info' {
  if (['active', 'published', 'visible', 'completed', 'resgatado', 'aceito'].includes(status)) return 'success';
  if (['draft', 'pending', 'in_progress', 'paused', 'aguardando'].includes(status)) return 'warning';
  if (['suspended', 'revoked', 'expired', 'cancelado', 'expirado', 'removed', 'error', 'rejected'].includes(status)) return 'error';
  if (['archived', 'inactive', 'superseded', 'hidden', 'replaced', 'resolved', 'dismissed'].includes(status)) return 'neutral';
  if (['student', 'coach', 'owner', 'private', 'public'].includes(status)) return 'info';
  return 'primary';
}

export function formatSupabaseError(error: unknown): string {
  const raw = error as { message?: string; details?: string; hint?: string; code?: string } | null;
  const message = raw?.message ?? 'Ocorreu um erro inesperado.';
  if (message.includes('duplicate key') || raw?.code === '23505') return 'Já existe um registro com estes dados.';
  if (raw?.code === '23503') return 'Este registro está vinculado a outros dados e não pode ser excluído. Use arquivar.';
  if (message.includes('row-level security')) return 'Você não tem permissão para esta operação.';
  if (message.includes('Failed to fetch') || message.includes('NetworkError')) return 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
  if (message.includes('Código inválido')) return message;
  return message;
}
