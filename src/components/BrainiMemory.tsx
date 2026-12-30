'use client';

import { useEffect, useState } from 'react';
import { Check, Lightbulb, LoaderCircle } from 'lucide-react';
import { useOffice } from './OfficeProvider';
import { api } from './UI';

type Memory = { senderName: string; signature: string; tone: 'formal' | 'friendly'; about: string };
const ABOUT_LIMIT = 500;

export function BrainiMemorySettings() {
  const { t } = useOffice();
  const [memory, setMemory] = useState<Memory | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Memory>('braini-memory').then(setMemory).catch(() => setFailed(true));
  }, []);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!memory) return;
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      await api('braini-memory', 'PUT', memory);
      setSaved(true);
    } catch {
      setError(t('Opslaan is niet gelukt. Probeer het opnieuw.', 'Speichern fehlgeschlagen. Bitte erneut versuchen.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cb-card flex flex-col gap-3 p-6">
      <h2 className="section-label">
        <Lightbulb size={19} />
        {t('Braini-geheugen', 'Braini-Gedächtnis')}
      </h2>
      <p className="max-w-2xl text-sm leading-relaxed text-mute">
        {t(
          'Wat Braini over jou en je voorkeuren mag weten. Deze voorkeuren gaan mee in elke AI-brief die je laat opstellen. Je bron-tekst wordt hier niet opgeslagen en gedeeld met niemand.',
          'Was Braini über dich und deine Vorlieben wissen darf. Diese Angaben fließen in jeden KI-Brief ein, den du erstellen lässt. Deine Quelltexte werden hier nicht gespeichert und mit niemandem geteilt.',
        )}
      </p>

      {failed && (
        <p className="text-sm text-mute" role="status">
          {t('Je geheugen kan niet geladen worden.', 'Dein Gedächtnis kann nicht geladen werden.')}
        </p>
      )}

      {!failed && !memory && (
        <p className="flex items-center gap-2 text-sm text-mute" role="status">
          <LoaderCircle className="animate-spin text-brand" size={16} />
          {t('Laden…', 'Laden…')}
        </p>
      )}

      {memory && (
        <form onSubmit={save} className="flex flex-col gap-3">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="cb-field" htmlFor="braini-sender">
              <span className="cb-field-label">{t('Afzendernaam', 'Absendername')}</span>
              <input
                id="braini-sender"
                className="w-full"
                value={memory.senderName}
                maxLength={255}
                autoComplete="name"
                onChange={(e) => setMemory({ ...memory, senderName: e.target.value })}
                placeholder={t('Bijv. Jan Jansen', 'Z. B. Jan Jansen')}
              />
            </label>
            <label className="cb-field" htmlFor="braini-tone">
              <span className="cb-field-label">{t('Toon', 'Ton')}</span>
              <select
                id="braini-tone"
                className="w-full"
                value={memory.tone}
                onChange={(e) => setMemory({ ...memory, tone: e.target.value === 'friendly' ? 'friendly' : 'formal' })}
              >
                <option value="formal">{t('Zakelijk / formeel', 'Geschäftlich / formal')}</option>
                <option value="friendly">{t('Vriendelijk / toegankelijk', 'Freundlich / zugänglich')}</option>
              </select>
            </label>
          </div>

          <label className="cb-field" htmlFor="braini-signature">
            <span className="cb-field-label">{t('Afsluiting', 'Grußformel')}</span>
            <input
              id="braini-signature"
              className="w-full"
              value={memory.signature}
              maxLength={160}
              onChange={(e) => setMemory({ ...memory, signature: e.target.value })}
              placeholder={t('Bijv. Met vriendelijke groet, Jan', 'Z. B. Mit freundlichen Grüßen, Jan')}
            />
          </label>

          <label className="cb-field" htmlFor="braini-about">
            <span className="cb-field-label">
              {t('Over jou', 'Über dich')} ({memory.about.length}/{ABOUT_LIMIT})
            </span>
            <textarea
              id="braini-about"
              className="w-full"
              rows={3}
              maxLength={ABOUT_LIMIT}
              value={memory.about}
              onChange={(e) => setMemory({ ...memory, about: e.target.value })}
              placeholder={t(
                'Bijv. ik run een klein grafisch bureau en schrijf vaak naar gemeente of verhuurder…',
                'Z. B. ich führe ein kleines Grafikstudio und schreibe oft an die Gemeinde oder den Vermieter…',
              )}
            />
          </label>

          <div className="flex items-center gap-3">
            <button type="submit" className="cb-btn cb-btn-violet" disabled={busy}>
              {busy ? t('Opslaan…', 'Speichern…') : t('Opslaan', 'Speichern')}
            </button>
            {saved && !busy && (
              <span className="inline-flex items-center gap-1 text-sm text-mute" role="status">
                <Check size={14} aria-hidden="true" />
                {t('Opgeslagen.', 'Gespeichert.')}
              </span>
            )}
            {error && (
              <span className="cb-field-error" role="alert">
                {error}
              </span>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
