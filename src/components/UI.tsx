'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  type ElementType,
} from 'react';
import { CheckCircle2, CircleAlert, LoaderCircle, X, type LucideIcon } from 'lucide-react';
import type { RecordList } from '@/lib/office';
import { useOffice } from './OfficeProvider';
import './ui.css';

export class RequestError extends Error {
  constructor(public status: number) {
    super(`Status ${status}`);
  }
}
export async function api<T = unknown>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    cache: 'no-store',
    ...(data !== undefined
      ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
      : {}),
  });
  if (!res.ok) throw new RequestError(res.status);
  return res.json();
}

export function useList<K extends keyof RecordList>(key: K, query = '') {
  const [items, setItems] = useState<RecordList[K]>([] as RecordList[K]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const version = useRef(0);
  const reload = useCallback(() => {
    const request = ++version.current;
    return api<RecordList>(key + query)
      .then((data) => {
        if (request === version.current) {
          setItems(data[key]);
          setFailed(false);
        }
      })
      .catch((error) => {
        if (request !== version.current) return;
        if (query === '?scope=admin' && error instanceof RequestError && error.status === 403)
          window.location.reload();
        else setFailed(true);
      })
      .finally(() => {
        if (request === version.current) setLoading(false);
      });
  }, [key, query]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { items, setItems, loading, failed, reload };
}

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="workspace-heading">
      <div>
        <h1 className="font-display">{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children && <div className="heading-tools">{children}</div>}
    </div>
  );
}
export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-content">
      <Icon size={30} strokeWidth={1.7} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Loading({ failed, retry }: { failed?: boolean; retry?: () => void }) {
  const { t } = useOffice();
  return (
    <div className="flex flex-col items-center gap-3 p-10 text-center text-sm text-mute" role="status">
      {failed ? (
        <>
          {t('Laden is niet gelukt.', 'Laden fehlgeschlagen.')}
          {retry && (
            <button onClick={retry} className="cb-btn cb-btn-ghost">
              {t('Opnieuw', 'Erneut versuchen')}
            </button>
          )}
        </>
      ) : (
        <>
          <LoaderCircle className="animate-spin text-brand" size={24} />
          {t('Laden…', 'Laden…')}
        </>
      )}
    </div>
  );
}
export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { t } = useOffice();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  return (
    <dialog
      className={`office-modal ${wide ? 'is-wide' : ''}`}
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-inside">
        <div className="modal-heading">
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            className="icon-ctrl"
            aria-label={t('Sluiten', 'Schließen')}
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
/* ── Design-system primitives (zie docs/DESIGN.md) ──────────────────────────
   Alles bouwt voort op de .cb-* klassen uit globals.css. Bestaande code
   blijft werken; nieuwe schermen gebruiken deze componenten. */

type ButtonVariant = 'violet' | 'ink' | 'ghost' | 'soft' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

export function Button({
  variant = 'violet',
  size = 'md',
  loading = false,
  block = false,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  block?: boolean;
}) {
  return (
    <button
      className={`cb-btn cb-btn-${variant} ${size === 'sm' ? 'cb-btn-sm' : size === 'lg' ? 'cb-btn-lg' : ''} ${block ? 'cb-btn-block' : ''} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <span className="cb-spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Card({
  className = '',
  children,
  hover = false,
  flat = false,
  accent = false,
}: {
  className?: string;
  children: ReactNode;
  hover?: boolean;
  flat?: boolean;
  accent?: boolean;
}) {
  return (
    <section
      className={`cb-card cb-card-pad ${hover ? 'cb-card-hover' : ''} ${flat ? 'cb-card-flat' : ''} ${accent ? 'cb-card-accent' : ''} ${className}`}
    >
      {children}
    </section>
  );
}

export type ChipTone = 'default' | 'violet' | 'ok' | 'warn' | 'danger' | 'info';

export function Chip({
  tone = 'default',
  dot = false,
  icon: Icon,
  children,
}: {
  tone?: ChipTone;
  dot?: boolean;
  icon?: LucideIcon;
  children: ReactNode;
}) {
  const toneClass = tone === 'default' ? '' : ` cb-chip-${tone}`;
  return (
    <span className={`cb-chip${toneClass} ${dot ? 'cb-chip-dot' : ''}`}>
      {Icon && <Icon size={14} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  const id = useId();
  const inputId = htmlFor ?? id;
  return (
    <div className="cb-field">
      <label className="cb-field-label" htmlFor={inputId}>
        {label}
      </label>
      {children}
      {hint && !error && <span className="cb-field-hint">{hint}</span>}
      {error && (
        <span className="cb-field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function Input({
  invalid = false,
  className = '',
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input className={`${invalid ? 'cb-input-invalid' : ''} ${className}`} aria-invalid={invalid || undefined} {...rest} />;
}

export function Textarea({
  invalid = false,
  className = '',
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea className={`${invalid ? 'cb-input-invalid' : ''} ${className}`} aria-invalid={invalid || undefined} {...rest} />;
}

export function Select({
  invalid = false,
  className = '',
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select className={`${invalid ? 'cb-input-invalid' : ''} ${className}`} aria-invalid={invalid || undefined} {...rest}>
      {children}
    </select>
  );
}

export function Skeleton({ width, height, className = '' }: { width?: string | number; height?: string | number; className?: string }) {
  return <span className={`cb-skeleton ${className}`} style={{ width, height }} aria-hidden="true" />;
}

export function Progress({ value, label }: { value: number; label?: string }) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div>
      {label && <div className="mb-2 text-sm font-bold">{label}</div>}
      <div className="cb-progress" role="progressbar" aria-valuenow={clamped} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <span style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}

export function Avatar({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <span className="cb-avatar" aria-hidden="true">
      {initials || '?'}
    </span>
  );
}

export function Toast({ tone = 'ok', children }: { tone?: 'ok' | 'error'; children: ReactNode }) {
  const Icon = tone === 'ok' ? CheckCircle2 : CircleAlert;
  return (
    <div className={`cb-toast cb-toast-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={18} aria-hidden="true" />
      {children}
    </div>
  );
}

/** Scroll-reveal: voegt .is-visible toe zodra het element in beeld komt. */
export function Reveal({
  children,
  className = '',
  delay = 0,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: 'div' | 'section' | 'article' | 'li';
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      el.classList.add('is-visible');
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const Component = Tag as ElementType;
  return (
    <Component ref={ref} className={`cb-reveal ${className}`} style={delay ? { transitionDelay: `${delay}ms` } : undefined}>
      {children}
    </Component>
  );
}

export function Confirm({
  name,
  onAccept,
  onClose,
}: {
  name: string;
  onAccept: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useOffice();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function accept() {
    setBusy(true);
    try {
      await onAccept();
      onClose();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return (
    <Modal title={t('Verwijderen?', 'Löschen?')} onClose={() => !busy && onClose()}>
      <p className="text-sm leading-relaxed wrap-anywhere text-mute">
        {t(
          `Je verwijdert “${name}”. Dit kun je niet ongedaan maken.`,
          `„${name}“ wird unwiderruflich gelöscht.`,
        )}
      </p>
      {failed && (
        <p className="form-error" role="alert">
          {t('Verwijderen mislukt.', 'Löschen fehlgeschlagen.')}
        </p>
      )}
      <div className="modal-actions">
        <button disabled={busy} className="cb-btn cb-btn-ghost" onClick={onClose}>
          {t('Annuleren', 'Abbrechen')}
        </button>
        <button disabled={busy} onClick={accept} className="cb-btn cb-btn-danger">
          {t('Verwijderen', 'Löschen')}
        </button>
      </div>
    </Modal>
  );
}
