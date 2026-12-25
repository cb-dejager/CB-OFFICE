'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { changesPrint } from '@/lib/document-fields';
import type { Draft } from '@/lib/drafts';
import type { Letter } from '@/lib/office';
import { RequestError } from './UI';

export type DraftPhase = 'start' | 'dirty' | 'saving' | 'saved' | 'failed' | 'conflict';
type ScheduledTask = { date: string; reminder: number };
type SaveOptions = { automatic?: boolean; task?: ScheduledTask; copy?: boolean };
type Basis = { id?: string; revision?: string; key?: string };

// Serialise writes. A queued manual save sees the ID and revision returned by any earlier autosave.
export function useDraftSync(
  initialDoc: Draft,
  id: string | undefined,
  owner: string | undefined,
  automatic: boolean,
  remember: (id: string) => void,
) {
  const [doc, setDoc] = useState(initialDoc);
  const [activeId, setActiveId] = useState(id);
  const [phase, setPhase] = useState<DraftPhase>('start');
  const [changedSignature, setChangedSignature] = useState(false);
  const [revision, setRevision] = useState<string>();
  const router = useRouter();
  const base = useRef<Basis>({ id });
  const latest = useRef(initialDoc);
  const counters = useRef({ edit: 0, ack: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const serial = useRef<Promise<unknown>>(Promise.resolve());
  const conflict = useRef(false);
  const alive = useRef(true);
  const removing = useRef(false);
  const signed = useRef(false);
  const taskId = useRef<string | undefined>(undefined);

  const initialise = useCallback((document: Draft, updatedAt?: string) => {
    base.current.revision = updatedAt;
    latest.current = document;
    setDoc(document);
    setRevision(updatedAt);
    setPhase(updatedAt ? 'saved' : 'start');
  }, []);

  const persist = useCallback(
    (options: SaveOptions = {}) => {
      clearTimeout(timer.current);
      const run = async () => {
        if (!owner || removing.current || (!alive.current && !options.automatic)) return;
        if (conflict.current && !options.copy) throw new RequestError(409);
        const number = counters.current.edit;
        const record = latest.current;
        if (
          options.automatic &&
          (!automatic ||
            counters.current.ack === number ||
            (!base.current.id && !record.subject.trim() && !record.title.trim() && !record.body.trim()))
        )
          return;
        if (options.copy) {
          base.current = {};
          conflict.current = false;
          signed.current = false;
        }
        if (alive.current) setPhase('saving');
        const target = base.current.id;
        if (!target) base.current.key ||= crypto.randomUUID();
        if (options.task) taskId.current ||= crypto.randomUUID();
        const recordToSave = options.copy
          ? {
              ...record,
              signature: '',
              title: `${(record.title || record.subject).slice(0, 223)} (${record.locale === 'de' ? 'Kopie' : 'kopie'})`,
            }
          : record;
        try {
          const response = await fetch(target ? `/api/letters/${target}` : '/api/letters', {
            method: target ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...recordToSave,
              workspace: owner,
              revision: base.current.revision,
              creationKey: target ? undefined : base.current.key,
              resigned: signed.current,
              task: options.task ? { ...options.task, id: taskId.current } : undefined,
            }),
          });
          if (!response.ok) throw new RequestError(response.status);
          const { letter } = (await response.json()) as { letter: Letter };
          if (options.task) taskId.current = undefined;
          counters.current.ack = number;
          base.current = { id: letter.id, revision: letter.updatedAt };
          if (!alive.current) return letter;
          setActiveId(letter.id);
          setRevision(letter.updatedAt);
          if (number === counters.current.edit) {
            signed.current = false;
            const next = options.copy ? recordToSave : record;
            if (
              (!options.automatic && !next.title.trim()) ||
              options.copy ||
              next.signature !== (letter.signature || '')
            ) {
              latest.current = { ...next, title: letter.title, signature: letter.signature || '' };
              setDoc(latest.current);
            }
            setPhase('saved');
          } else setPhase('dirty');
          // Keep focus and cursor intact while giving a new draft a reloadable URL.
          if (
            !target &&
            !options.copy &&
            (location.pathname === '/generator' || location.pathname === '/brieven/nieuw')
          ) {
            const url = new URL(location.href);
            url.searchParams.set('concept', letter.id);
            remember(letter.id);
            window.history.replaceState(null, '', url.pathname + url.search);
          }
          return letter;
        } catch (err) {
          if (err instanceof RequestError && [409, 404, 403].includes(err.status)) conflict.current = true;
          if (alive.current) setPhase(conflict.current ? 'conflict' : 'failed');
          throw err;
        }
      };
      const scheduled = serial.current.then(run, run);
      serial.current = scheduled.catch(() => undefined);
      return scheduled;
    },
    [automatic, owner, remember],
  );

  function change(patch: Partial<Draft>) {
    const current = latest.current;
    const remove = !!current.signature && changesPrint(current, patch);
    if (remove) {
      setChangedSignature(true);
      signed.current = false;
    }
    if (patch.signature !== undefined) {
      signed.current = !!patch.signature;
      setChangedSignature(false);
    }
    const updated = { ...current, ...patch, ...(remove ? { signature: '' } : {}) };
    latest.current = updated;
    setDoc(updated);
    counters.current.edit++;
    if (conflict.current) return;
    setPhase('dirty');
    if (!automatic) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void persist({ automatic: true }).catch(() => undefined);
    }, 1550);
  }

  // Warn before losing edits. Only private, signed-in workspaces can autosave a document.
  useEffect(() => {
    alive.current = true;
    const unsaved = () =>
      counters.current.ack !== counters.current.edit &&
      !removing.current &&
      !!(
        base.current.id ||
        latest.current.title.trim() ||
        latest.current.subject.trim() ||
        latest.current.body.trim()
      );
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (automatic && unsaved()) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const whenHidden = () => {
      if (document.hidden && automatic && unsaved() && !conflict.current)
        void persist({ automatic: true }).catch(() => undefined);
    };
    const beforeLink = (event: MouseEvent) => {
      if (
        !automatic ||
        !unsaved() ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.defaultPrevented ||
        event.button !== 0
      )
        return;
      const anchor = (event.target as Element)?.closest('a');
      if (
        !anchor ||
        anchor.target === '_blank' ||
        anchor.hasAttribute('download') ||
        anchor.origin !== location.origin ||
        anchor.pathname.startsWith('/api/')
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      if (conflict.current) {
        // Use the browser's unsaved-work prompt for a deliberate exit from a conflict.
        window.location.assign(anchor.href);
        return;
      }
      void persist({ automatic: true })
        .then(() => {
          if (alive.current && !unsaved()) router.push(anchor.pathname + anchor.search + anchor.hash);
        })
        .catch(() => undefined);
    };
    document.addEventListener('click', beforeLink, true);
    document.addEventListener('visibilitychange', whenHidden);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      document.removeEventListener('click', beforeLink, true);
      document.removeEventListener('visibilitychange', whenHidden);
      window.removeEventListener('beforeunload', beforeUnload);
      if (automatic && unsaved() && !conflict.current)
        void persist({ automatic: true }).catch(() => undefined);
    };
  }, [automatic, persist, router]);

  async function remove() {
    clearTimeout(timer.current);
    removing.current = true;
    try {
      await serial.current;
      if (!base.current.id) return;
      const response = await fetch(`/api/letters/${base.current.id}`, { method: 'DELETE' });
      if (!response.ok) throw new RequestError(response.status);
      counters.current.ack = counters.current.edit;
    } catch (e) {
      removing.current = false;
      throw e;
    }
  }
  return { doc, activeId, phase, revision, initialise, change, persist, remove, changedSignature };
}
