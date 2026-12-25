'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, FilePenLine, LoaderCircle, Sparkles } from 'lucide-react';
import type { exampleDraft } from '@/lib/drafts';
import { useOffice } from './OfficeProvider';

export function BrainiDraft({ instruction, close }: { instruction: string; close: () => void }) {
  const { t, ai, user, locale, stageTransfer } = useOffice();
  const [result, setResult] = useState<(ReturnType<typeof exampleDraft> & { lang: 'nl' | 'de' }) | null>(
    null,
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const router = useRouter();
  const editor = user ? '/generator' : '/gratis';
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [],
  );

  async function compose() {
    if (busy) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError('');
    const request = { source: '', senderName: '', instruction, locale };
    try {
      let prepared: ReturnType<typeof exampleDraft>;
      if (ai) {
        // Only this single instruction leaves the tab and only after the explicit AI action.
        const response = await fetch('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        prepared = await response.json();
      } else {
        prepared = (await import('@/lib/drafts')).exampleDraft(request);
      }
      if (!controller.signal.aborted) setResult({ ...prepared, lang: locale });
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(
          reason instanceof Error && reason.message === '429'
            ? t(
                'De uurlimiet voor AI is bereikt. Probeer het later opnieuw.',
                'Das Stundenlimit für KI wurde erreicht. Versuche es später erneut.',
              )
            : t(
                'Het concept is niet gelukt. Je kunt verder in de Briefstudio.',
                'Der Entwurf ist nicht verfügbar. Du kannst im Briefstudio fortfahren.',
              ),
        );
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function openEditor() {
    const key = result
      ? stageTransfer({
          kind: 'draft',
          subject: result.subject,
          body: result.body,
          deadlineHint: result.deadlineHint,
        })
      : stageTransfer({ kind: 'instruction', text: instruction });
    close();
    router.push(`${editor}?start=ai&pick=${key}${result ? `&lang=${result.lang}` : ''}`);
  }
  return (
    <div className="braini-compose">
      {result ? (
        <>
          <div className="braini-letter" lang={result.lang}>
            <b>
              {result.demo ? t('Voorbeeld · zonder AI', 'Beispiel · ohne KI') : t('AI-concept', 'KI-Entwurf')}
            </b>
            <strong>{result.subject}</strong>
            <p>{result.body}</p>
          </div>
          <small>
            {t(
              'Controleer de inhoud en vul eventuele velden tussen blokhaken in.',
              'Bitte prüfe den Text und ergänze die Angaben in eckigen Klammern.',
            )}
          </small>
        </>
      ) : (
        <>
          {ai
            ? t(
                'Wil je dat ik een concept maak? Alleen je laatste schrijfopdracht gaat dan naar OpenAI.',
                'Soll ich einen Entwurf schreiben? Nur deine letzte Schreibanweisung wird dann an OpenAI übermittelt.',
              )
            : t(
                'Bekijk een voorbeeld op basis van je opdracht of werk verder in de Briefstudio. Dit voorbeeld gebruikt geen externe AI.',
                'Sieh dir ein Beispiel zu deiner Anweisung an oder arbeite im Briefstudio weiter. Dieses Beispiel verwendet keine externe KI.',
              )}
          <button type="button" className="braini-link" onClick={compose} disabled={busy}>
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {ai
              ? t('AI-concept maken', 'KI-Entwurf erstellen')
              : t('Bekijk voorbeeldbrief', 'Beispielbrief ansehen')}
          </button>
          {error && <small role="alert">{error}</small>}
        </>
      )}
      <button type="button" className="braini-link" disabled={busy} onClick={openEditor}>
        <FilePenLine size={16} />
        {result
          ? t('Bewerk in Briefstudio', 'Im Briefstudio bearbeiten')
          : t('Neem opdracht mee', 'Anweisung übernehmen')}
        <ArrowRight size={15} />
      </button>
    </div>
  );
}
