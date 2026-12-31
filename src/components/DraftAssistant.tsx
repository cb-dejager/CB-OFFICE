'use client';

import { useState, useEffect, useEffectEvent } from 'react';
import {
  ArrowDown,
  CheckCircle2,
  ChevronDown,
  FileInput,
  LayoutTemplate,
  LoaderCircle,
  LockKeyhole,
  ScanLine,
  Sparkles,
  WandSparkles,
  X,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { TEMPLATES } from '@/lib/templates';
import { exampleDraft, fromTemplate, type Draft } from '@/lib/drafts';
import type { Contact, Profile } from '@/lib/office';
import { api, RequestError } from './UI';
import { useOffice } from './OfficeProvider';
import { Flag } from './BrandHeader';
import dynamic from 'next/dynamic';
import Image from 'next/image';
const ScanDialog = dynamic(() => import('./scanner/ScanDialog'), { ssr: false });

const forms = TEMPLATES.filter((item) => item.category === 'Formulier');
export function DocLanguage({ value, onChange }: { value: string; onChange: (language: string) => void }) {
  const { t } = useOffice();
  return (
    <div className="doc-language" aria-label={t('Taal van het document', 'Dokumentsprache')} role="group">
      {['nl', 'de'].map((lang) => (
        <button type="button" key={lang} onClick={() => onChange(lang)} aria-pressed={value === lang}>
          <Flag country={lang} />
          {lang.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

export function DraftAssistant({
  start,
  guest,
  doc,
  profile,
  contact,
  onChange,
  onResult,
}: {
  start: string;
  guest: boolean;
  doc: Draft;
  profile?: Profile;
  contact?: Contact;
  onChange: (change: Partial<Draft>) => void;
  onResult: (change: Partial<Draft>) => void;
}) {
  const { t, ai, claimTransfer, premium } = useOffice();
  const transfer = useSearchParams().get('pick');
  const takeUpload = useEffectEvent((key: string) => {
    const data = claimTransfer(key);
    if (data?.kind === 'draft') {
      onResult({
        subject: data.subject,
        title: data.subject,
        body: data.body,
        deadlineHint: data.deadlineHint,
        kind: 'letter',
      });
    }
    if (data?.kind === 'scan') loadText(data.text);
    if (data?.kind === 'instruction') {
      setMode('ai');
      setInstruction(data.text);
    }
  });
  useEffect(() => {
    if (transfer) takeUpload(transfer);
  }, [transfer]);
  const [scanner, showScanner] = useState<File[] | null>(null);
  const [mode, setMode] = useState(start);
  const [fileName, setFileName] = useState('');
  const [source, setSource] = useState('');
  const [instruction, setInstruction] = useState('');
  const [form, setForm] = useState(forms[0].id);
  const [drag, setDrag] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const local = !ai || guest;
  const german = doc.locale === 'de';
  const busy = generating;
  const tabs = [
    { id: 'scan', title: t('Scannen', 'Scannen'), Icon: ScanLine },
    { id: 'ai', title: t('Braini AI', 'Braini KI'), Icon: Sparkles },
    { id: 'form', title: t('Formulieren', 'Formulare'), Icon: LayoutTemplate },
  ];
  const example = t(
    'Vraag twee weken uitstel om de documenten aan te leveren.',
    'Bitte um zwei Wochen mehr Zeit, um die Unterlagen nachzureichen.',
  );
  const sample = () => {
    setError('');
    setInstruction(example);
    if (mode === 'scan') {
      setFileName(t('Voorbeeldbrief', 'Beispielbrief'));
      setSource(
        'Finanzamt Berlin\nBetreff: Anforderung von Unterlagen\nAktenzeichen: FA-27435\n\nSehr geehrte Damen und Herren,\nbitte senden Sie uns die fehlenden Unterlagen bis zum 17.05.2027 zu.\n\nMit freundlichen Grüßen\nFinanzamt Berlin',
      );
    }
  };
  function loadText(text: string) {
    setMode('scan');
    setFileName(t('Documentscan', 'Dokumentenscan'));
    setError('');
    setSource(text);
    showScanner(null);
  }
  async function generate(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (mode === 'form') return onResult(fromTemplate(form, doc.locale, profile, contact));
    const data = {
      source: mode === 'scan' ? source.trim() : '',
      instruction: instruction.trim(),
      locale: doc.locale,
      senderName: doc.senderName,
    };
    if (!data.instruction && !data.source) {
      setError(
        t('Voeg eerst tekst toe of gebruik het voorbeeld.', 'Gib zuerst Text ein oder nutze das Beispiel.'),
      );
      return;
    }
    if (data.source.length > 30000) {
      setError(t('Kort de brontekst in tot 30.000 tekens.', 'Kürze den Quelltext auf 30.000 Zeichen.'));
      return;
    }
    setGenerating(true);
    try {
      const result = local
        ? exampleDraft(data)
        : await api<ReturnType<typeof exampleDraft>>('generate', 'POST', data);
      onResult({
        subject: result.subject,
        body: result.body,
        deadlineHint: result.deadlineHint || '',
        title: result.subject,
        kind: 'letter',
      });
    } catch (err) {
      setError(
        err instanceof RequestError && err.status === 429
          ? t(
              'De uurlimiet is bereikt. Probeer het later opnieuw.',
              'Stundenlimit erreicht. Versuche es später erneut.',
            )
          : t(
              'De assistent is niet bereikbaar. Probeer het opnieuw of schrijf de brief zelf.',
              'Der Assistent ist nicht erreichbar. Versuche es erneut oder schreibe selbst.',
            ),
      );
    } finally {
      setGenerating(false);
    }
  }
  return (
    <form onSubmit={generate} className="cb-card writer-card assistant-box">
      <div className="flex items-center gap-3 pb-4">
        <Image
          className="rounded-full"
          src="/logo/collabrains-partner-api-icon-512.png"
          width={43}
          height={43}
          alt=""
        />
        <div className="text-sm">
          <b>Braini</b>
          <p className="text-xs text-mute">
            {local
              ? t('Briefassistent · voorbeeldmodus', 'Briefassistent · Beispielmodus')
              : t('Je AI-briefassistent', 'Dein KI-Briefassistent')}
          </p>
        </div>
      </div>
      <div className="assistant-tabs">
        {tabs.map(({ id, Icon, title }) => (
          <button
            key={id}
            disabled={busy}
            type="button"
            aria-pressed={mode === id}
            onClick={() => {
              setMode(id);
              setError('');
            }}
          >
            <Icon size={16} />
            {title}
          </button>
        ))}
      </div>
      <div className="doc-setting">
        <span>{t('Taal van je brief', 'Briefsprache')}</span>
        <DocLanguage value={doc.locale} onChange={(locale) => onChange({ locale })} />
      </div>
      {mode === 'scan' && (
        <>
          {scanner && <ScanDialog initialFiles={scanner} onUse={loadText} close={() => showScanner(null)} />}
          {fileName ? (
            <div className="loaded-file">
              <CheckCircle2 size={18} />
              <span>{fileName}</span>
              <button
                type="button"
                className="icon-ctrl"
                disabled={busy}
                onClick={() => {
                  setFileName('');
                  setSource('');
                  setError('');
                }}
                aria-label={t('Bestand wissen', 'Datei entfernen')}
              >
                <X size={15} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                showScanner(Array.from(e.dataTransfer.files));
              }}
              className={`drop-file ${drag ? 'dragging' : ''}`}
              onClick={() => showScanner([])}
            >
              <span>
                <ScanLine size={24} />
              </span>
              <b>{t('Scannen of uploaden', 'Scannen oder hochladen')}</b>
              <small>
                {premium
                  ? t('Camera, foto’s of pdf · tot 10 pagina’s', 'Kamera, Fotos oder PDF · bis zu 10 Seiten')
                  : t('Camera, foto’s of pdf · demo van 1 pagina', 'Kamera, Fotos oder PDF · Demo mit 1 Seite')}
              </small>
            </button>
          )}
          <details className="original-source" open={!!source || undefined} key={fileName}>
            <summary>
              {fileName
                ? t('Controleer de tekst', 'Text überprüfen')
                : t('Of plak je tekst', 'Oder Text einfügen')}
              <ChevronDown size={15} />
            </summary>
            <textarea
              rows={5}
              aria-label={t('Tekst van de brief', 'Brieftext')}
              placeholder={t('Je ontvangen brief…', 'Eingegangener Brief…')}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </details>
        </>
      )}
      {mode === 'form' ? (
        <div className="grid gap-3">
          <label className="form-label">
            {t('Kies een formulier', 'Formular auswählen')}
            <select value={form} onChange={(e) => setForm(e.target.value)}>
              {forms.map((x) => (
                <option key={x.id} value={x.id}>
                  {german ? x.titleDe : x.titleNl}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm leading-relaxed text-mute">
            {t(
              'Vul de ontbrekende gegevens tussen blokhaken aan in de editor.',
              'Ergänze die Angaben in eckigen Klammern im Editor.',
            )}
          </p>
        </div>
      ) : (
        <>
          <div className="instruction-field">
            <div>
              <label htmlFor="instruction">
                {mode === 'scan'
                  ? t('Wat wil je antwoorden?', 'Wie möchtest du antworten?')
                  : t('Waarover wil je schrijven?', 'Worüber möchtest du schreiben?')}
              </label>
              <button type="button" className="mini-link" onClick={sample} disabled={busy}>
                {t('Voorbeeld', 'Beispiel')}
              </button>
            </div>
            <textarea
              rows={mode === 'ai' ? 5 : 3}
              maxLength={3000}
              id="instruction"
              placeholder={example}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
            />
          </div>
          <p className="assistant-note">
            <LockKeyhole size={14} />
            {local
              ? t(
                  'Voorbeeldmodus zonder externe AI. Alleen het concept gaat naar de editor, niet het bronbestand.',
                  'Beispielmodus ohne externe KI. Nur der Entwurf wird in den Editor übernommen, nicht die Originaldatei.',
                )
              : t(
                  'Alleen je opdracht, de tekst en je naam gaan bij het maken van een concept naar OpenAI.',
                  'Nur dein Auftrag, der Text und dein Name werden beim Erstellen an OpenAI übermittelt.',
                )}
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <button disabled={busy} type="submit" className="cb-btn cb-btn-violet min-h-12 w-full">
        {generating ? (
          <LoaderCircle className="animate-spin" size={17} />
        ) : mode === 'form' ? (
          <FileInput size={17} />
        ) : (
          <WandSparkles size={17} />
        )}
        {generating
          ? t('Bezig…', 'Wird erstellt…')
          : mode === 'form'
            ? t('Formulier openen', 'Formular öffnen')
            : t('Concept maken', 'Entwurf erstellen')}
      </button>
      {mode === 'scan' && source && (
        <button
          type="button"
          disabled={busy}
          className="mini-link mx-auto"
          onClick={() =>
            onResult({ body: source.slice(0, 30000), title: fileName || t('Scan', 'Scan'), kind: 'letter' })
          }
        >
          {t('Gebruik de gelezen tekst', 'Gelesenen Text übernehmen')} <ArrowDown size={14} />
        </button>
      )}
    </form>
  );
}
