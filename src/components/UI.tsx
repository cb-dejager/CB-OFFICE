'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { LoaderCircle, X, type LucideIcon } from 'lucide-react';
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
