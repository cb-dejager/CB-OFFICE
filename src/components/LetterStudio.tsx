'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  CloudCheck,
  Cloud,
  History,
  ListChecks,
  LayoutTemplate,
  Signature,
  Copy,
  PenLine,
  ArrowUpRight,
  BookUser,
  CalendarDays,
  ChevronDown,
  Download,
  Eye,
  FilePenLine,
  LoaderCircle,
  Mail,
  Save,
  Send,
  Trash2,
  WandSparkles,
} from 'lucide-react';
import { DraftAssistant, DocLanguage } from './DraftAssistant';
import { A4Preview } from './A4Preview';
import { MailLetter } from './MailLetter';
import { useOffice } from './OfficeProvider';
import { SignaturePad, MarkPreview } from './SignaturePad';
import { useDraftSync } from './useDraftSync';
import { FieldHelp } from './FieldHelp';
import { switchTemplate, swapParty } from '@/lib/document-fields';
import { HistoryDialog } from './HistoryDialog';
import { LetterCheck, readiness, type FixTarget } from './LetterCheck';
import { isId } from '@/lib/office';
import { KeepDraft } from './KeepDraft';
import { Confirm, PageHead, Modal, Loading, api, RequestError } from './UI';
import {
  draftDefaults,
  normalizeDraft,
  recipientFields,
  senderFields,
  fromTemplate,
  completeAddress,
  type Draft,
} from '@/lib/drafts';
import type { Profile, Contact, Letter } from '@/lib/office';
import { downloadPdf } from '@/lib/printing';
import { TemplatePicker } from './TemplateLibrary';
import './studio.css';
import './studio-tools.css';

type Props = { id?: string; guest?: boolean; assistant?: boolean };
export function LetterStudio(props: Props) {
  const params = useSearchParams();
  const stable = new URLSearchParams(params.toString());
  stable.delete('concept');
  stable.delete('taal');
  const concept = props.guest || props.id ? null : params.get('concept');
  // Adding the initial bookmark is part of the current edit. Leaving that bookmark
  // (including another click on New letter) starts a fresh, independent editor.
  const [session, setSession] = useState({ concept, turn: 0, assigned: '' });
  const remember = useCallback(
    (assigned: string) => setSession((previous) => ({ ...previous, assigned })),
    [],
  );
  if (session.concept !== concept) {
    const writingBookmark = !!concept && !session.concept && session.assigned === concept;
    setSession({ concept, turn: session.turn + (writingBookmark ? 0 : 1), assigned: '' });
  }
  return (
    <Writer
      key={`${session.turn}:${props.id || 'create'}:${stable.toString()}`}
      {...props}
      remember={remember}
    />
  );
}

function Writer({
  id: routeId,
  guest = false,
  assistant = false,
  remember,
}: Props & { remember: (id: string) => void }) {
  const params = useSearchParams();
  const router = useRouter();
  const { t, locale, user, mail } = useOffice();
  const registered = !!user && !guest;
  const automatic = registered && !user.demo;
  const [id] = useState(() => {
    const resume = params.get('concept');
    return routeId || (registered && isId(resume) ? resume : undefined);
  });
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const template = params.get('template');
  const language = params.get('lang') === 'de' ? 'de' : params.get('lang') === 'nl' ? 'nl' : locale;
  const destination = params.get('to') === 'DE' ? 'DE' : params.get('to') === 'NL' ? 'NL' : undefined;
  const { doc, activeId, phase, revision, initialise, change, persist, remove, changedSignature } =
    useDraftSync(
      {
        ...draftDefaults,
        locale: language,
        senderCountry: language === 'de' ? 'DE' : 'NL',
        recipientCountry: destination || language.toUpperCase(),
        ...(guest && template ? fromTemplate(template, language) : {}),
      },
      id,
      registered ? user.id : undefined,
      automatic,
      remember,
    );
  const initialAssistant = assistant && !id && !template && params.get('start') !== 'write';
  const [loaded, setLoaded] = useState(!registered);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [langInfo, setLangInfo] = useState<'template' | 'date' | 'party' | null>(null);
  const [showAddress, setShowAddress] = useState(!initialAssistant && !template && !guest);
  const [showReminder, setShowReminder] = useState(false);
  const [reminder, setReminder] = useState(7);
  const [createdTask, setCreatedTask] = useState(false);
  const [dialog, setDialog] = useState('');
  const [suggestion, setSuggestion] = useState<Partial<Draft>>();
  const [mailId, setMailId] = useState<string>();
  const [showAssistant, setShowAssistant] = useState(initialAssistant);
  const details = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const bodyInput = useRef<HTMLTextAreaElement>(null);

  const { text, score, fields } = readiness(doc);
  const initial = useRef({
    language,
    destination,
    template,
    profile: params.get('profile'),
    recipient: params.get('recipient'),
  });
  const start = params.get('start') || 'scan';
  const mode = ['ai', 'scan', 'form'].includes(start) ? start : 'scan';
  const de = doc.locale === 'de';
  const contact = contacts.find((c) => c.id === doc.contactId);
  const profile = profiles.find((c) => c.id === doc.profileId);
  useEffect(() => {
    if (!registered) return;
    let alive = true;
    Promise.all([
      api<{ profiles: Profile[] }>('profiles'),
      api<{ contacts: Contact[] }>('contacts'),
      id ? api<{ letter: Letter }>(`letters/${id}`) : null,
    ])
      .then(([p, c, loadedDoc]) => {
        if (!alive) return;
        setProfiles(p.profiles);
        setContacts(c.contacts);
        const options = initial.current;
        const sender =
          p.profiles.find((i) => i.id === options.profile) ||
          p.profiles.find((i) => i.isDefault) ||
          p.profiles[0];
        const recipient = c.contacts.find((i) => i.id === options.recipient);
        if (loadedDoc) initialise(normalizeDraft(loadedDoc.letter), loadedDoc.letter.updatedAt);
        else
          initialise({
            ...draftDefaults,
            locale: options.language,
            ...senderFields(sender),
            ...recipientFields(recipient),
            recipientCountry: recipient?.country || options.destination || options.language.toUpperCase(),
            ...fromTemplate(options.template || '', options.language, sender, recipient),
          });
        setLoaded(true);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [id, registered, initialise]);
  function update(patch: Partial<Draft>) {
    setLangInfo(null);
    if (patch.locale && patch.locale !== doc.locale && Object.keys(patch).length === 1) {
      const converted = switchTemplate(doc, patch.locale);
      if (converted) {
        change(converted);
        setLangInfo('template');
      } else {
        change(patch);
        if (doc.body) setLangInfo('date');
      }
    } else change(patch);
    setError('');
  }
  function setParty(sender: boolean, personId: string) {
    const profile = profiles.find((p) => p.id === personId);
    const contact = contacts.find((c) => c.id === personId);
    const text = swapParty(doc, sender ? 'sender' : 'recipient', sender ? profile : contact);
    update({
      ...(sender ? senderFields(profile) : recipientFields(contact)),
      ...(text ? { body: text } : {}),
    });
    if (!text && doc.body.trim()) setLangInfo('party');
  }
  function applySuggestion(value: Partial<Draft>) {
    update(value);
    setSuggestion(undefined);
    setDialog('');
    setShowAssistant(false);
    setShowAddress(false);
    setTimeout(() => editor.current?.scrollIntoView({ block: 'start' }), 70);
  }
  function propose(value: Partial<Draft>) {
    if (doc.body.trim()) {
      setSuggestion(value);
      setDialog('replace');
    } else applySuggestion(value);
  }
  async function save(action: string) {
    if (busy) return;
    setError('');
    if (!doc.body.trim() && (action !== 'save' || (!doc.title.trim() && !doc.subject.trim()))) {
      setError(t('Vul een brieftekst in.', 'Füge den Brieftext hinzu.'));
      return;
    }
    if ((action === 'mail' || action === 'post') && fields) {
      setDialog('check');
      return;
    }
    if (action === 'post' && !completeAddress(doc)) {
      setShowAddress(true);
      setError(
        t(
          'Vul eerst beide namen, adressen en de brieftekst in.',
          'Bitte beide Namen, Anschriften und den Brieftext ausfüllen.',
        ),
      );
      setTimeout(() => details.current?.scrollIntoView({ block: 'center' }), 50);
      return;
    }
    if (showReminder && !doc.deadlineHint) {
      setError(t('Kies een datum voor de taak.', 'Wähle ein Datum für die Aufgabe.'));
      return;
    }
    if (action === 'mail' && (!registered || !mail)) {
      setMailId(undefined);
      setDialog('mail');
      return;
    }
    if (!registered) return;
    setBusy(action);
    try {
      const saved = await persist({ task: showReminder ? { date: doc.deadlineHint, reminder } : undefined });
      if (!saved) return;
      if (showReminder) {
        setShowReminder(false);
        setCreatedTask(true);
      }
      if (action === 'mail') {
        setMailId(saved.id);
        setDialog('mail');
      }
      if (action === 'post')
        router.push(
          `/checkout?letterId=${saved.id}${params.get('method') === 'registered' ? '&method=registered' : ''}`,
        );
    } catch (err) {
      if (err instanceof RequestError && [409, 403, 404].includes(err.status)) {
        setError(
          t(
            'Deze brief is in een ander tabblad gewijzigd. Kopieer je tekst en laad de pagina opnieuw.',
            'Dieser Brief wurde in einem anderen Tab geändert. Kopiere deinen Text und lade neu.',
          ),
        );
        return;
      }
      setError(
        t(
          'Opslaan mislukt. Controleer je gegevens en probeer het opnieuw.',
          'Speichern fehlgeschlagen. Bitte prüfe deine Angaben.',
        ),
      );
    } finally {
      setBusy('');
    }
  }
  async function openVersions() {
    setBusy('history');
    try {
      if (phase === 'dirty' || phase === 'saving' || phase === 'failed') await persist();
      setDialog('history');
    } catch {
      setError(t('Sla je wijzigingen eerst op.', 'Speichere zuerst deine Änderungen.'));
    } finally {
      setBusy('');
    }
  }
  async function restore(draft: Draft) {
    update({
      ...draft,
      signature: '',
      profileId: profiles.some((p) => p.id === draft.profileId) ? draft.profileId : '',
      contactId: contacts.some((c) => c.id === draft.contactId) ? draft.contactId : '',
    });
    setShowAssistant(false);
    setShowAddress(false);
    await persist();
    setDialog('');
    setTimeout(() => editor.current?.scrollIntoView({ block: 'start' }), 70);
  }
  async function copyCurrent() {
    setBusy('copy');
    setError('');
    try {
      const copy = await persist({ copy: true });
      if (copy) router.replace(`/brieven/${copy.id}`);
    } catch {
      setError(
        t(
          'Je kopie kon niet worden bewaard. Download de pdf om je tekst te behouden.',
          'Kopie nicht gespeichert. Lade die PDF herunter, um den Text zu sichern.',
        ),
      );
    } finally {
      setBusy('');
    }
  }
  function jump(where: FixTarget) {
    setDialog('');
    if (where === 'signature' && text && !fields) {
      setDialog('signature');
      return;
    }
    if (where === 'address') setShowAddress(true);
    setTimeout(() => {
      if (where === 'address') {
        details.current?.scrollIntoView({ block: 'center' });
        return;
      }
      if (where !== 'text' && fields) {
        const helper = editor.current?.querySelector<HTMLButtonElement>('.helper-toggle');
        if (helper?.getAttribute('aria-expanded') === 'false') helper.click();
        helper?.focus({ preventScroll: true });
        helper?.scrollIntoView({ block: 'center' });
        return;
      }
      bodyInput.current?.focus({ preventScroll: true });
      bodyInput.current?.scrollIntoView({ block: 'center' });
    }, 60);
  }
  function startSigning() {
    if (!text || fields) {
      setDialog('check');
      return;
    }
    setDialog('signature');
  }
  async function download(proceed = false) {
    if (!doc.body.trim()) {
      setError(t('Vul eerst de brieftekst in.', 'Füge zuerst den Brieftext hinzu.'));
      return;
    }
    if (!proceed && fields) {
      setDialog('unfinished');
      return;
    }
    setBusy('pdf');
    setError('');
    try {
      await downloadPdf([doc], doc.title || doc.subject || 'CollaBrains Office');
    } catch {
      setError(t('Download mislukt.', 'Download fehlgeschlagen.'));
    } finally {
      setBusy('');
    }
  }
  if (!loaded) return <Loading failed={failed} retry={() => window.location.reload()} />;
  const title = guest
    ? t('Briefstudio', 'Briefstudio')
    : id
      ? t('Brief bewerken', 'Brief bearbeiten')
      : t('Nieuwe brief', 'Neuer Brief');
  const saveLabel =
    phase === 'saving'
      ? t('Opslaan…', 'Speichern…')
      : phase === 'conflict'
        ? t('Andere versie gevonden', 'Neue Version gefunden')
        : phase === 'failed'
          ? t('Opslaan mislukt', 'Speichern fehlgeschlagen')
          : phase === 'saved'
            ? t('Opgeslagen', 'Gespeichert')
            : phase === 'dirty'
              ? t('Niet opgeslagen', 'Nicht gespeichert')
              : automatic
                ? t('Automatisch opslaan aan', 'Autospeichern aktiv')
                : t('Handmatig opslaan', 'Manuell speichern');
  const address = (sender: boolean) => {
    const key = sender ? 'sender' : 'recipient';
    const label = sender ? t('Afzender', 'Absender') : t('Ontvanger', 'Empfänger');
    return (
      <div className="address-block">
        <div className="address-title">{label}</div>
        {registered && (sender ? profiles.length : contacts.length) > 0 && (
          <select
            aria-label={label}
            value={sender ? doc.profileId : doc.contactId}
            onChange={(e) => setParty(sender, e.target.value)}
          >
            <option value="">{t('Zelf invoeren', 'Selbst eingeben')}</option>
            {sender
              ? profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))
              : contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.organization || c.name}
                  </option>
                ))}
          </select>
        )}
        <input
          aria-label={`${label}: ${t('Naam', 'Name')}`}
          value={doc[`${key}Name`]}
          placeholder={t('Naam of organisatie', 'Name oder Firma')}
          maxLength={115}
          onChange={(e) => update({ [`${key}Name`]: e.target.value })}
        />
        <textarea
          aria-label={`${label}: ${t('Adres', 'Adresse')}`}
          value={doc[`${key}Address`]}
          maxLength={170}
          rows={3}
          placeholder={t('Straat en nummer\nPostcode en plaats', 'Straße und Hausnr.\nPLZ und Ort')}
          onChange={(e) => update({ [`${key}Address`]: e.target.value })}
        />
        <select
          aria-label={`${label}: ${t('Land', 'Land')}`}
          value={doc[`${key}Country`]}
          onChange={(e) => update({ [`${key}Country`]: e.target.value })}
        >
          <option value="NL">{t('Nederland', 'Niederlande')}</option>
          <option value="DE">{t('Duitsland', 'Deutschland')}</option>
        </select>
      </div>
    );
  };
  return (
    <div className="letter-studio">
      <PageHead
        title={title}
        sub={
          guest
            ? t(
                'Werk zonder account. Je kiest zelf of je de brief bewaart.',
                'Ohne Konto starten. Du entscheidest, ob du speicherst.',
              )
            : undefined
        }
      >
        {registered && (
          <span className={`sync-label phase-${phase}`} role="status">
            {phase === 'saving' ? (
              <LoaderCircle size={15} className="animate-spin" />
            ) : phase === 'saved' ? (
              <CloudCheck size={16} />
            ) : (
              <Cloud size={16} />
            )}
            {saveLabel}
          </span>
        )}
        {automatic && activeId && (
          <button
            type="button"
            disabled={!!busy || phase === 'conflict'}
            onClick={openVersions}
            className="icon-ctrl"
            aria-label={t('Versiegeschiedenis', 'Versionsverlauf')}
            title={t('Versiegeschiedenis', 'Versionsverlauf')}
          >
            <History size={17} />
          </button>
        )}
        {phase === 'saved' && registered && (
          <Link href="/brieven" className="sync-to-docs">
            {t('Documenten', 'Dokumente')} <ArrowUpRight size={14} />
          </Link>
        )}
      </PageHead>
      {phase === 'conflict' && (
        <section className="version-notice" role="alert">
          <b>{t('Je wijzigingen zijn niet overschreven.', 'Deine Änderungen wurden nicht überschrieben.')}</b>
          <p>
            {t(
              'De opgeslagen versie is gewijzigd of niet meer beschikbaar. Bewaar je eigen tekst zonder handtekening als kopie of laad het document opnieuw.',
              'Das Dokument wurde geändert oder entfernt. Speichere deinen Text ohne Unterschrift als Kopie oder lade es neu.',
            )}
          </p>
          <div className="button-row">
            <button disabled={!!busy} className="cb-btn cb-btn-ink" onClick={copyCurrent}>
              <Copy size={15} />
              {t('Kopie bewaren', 'Kopie speichern')}
            </button>
            <button type="button" className="cb-btn cb-btn-ghost" onClick={() => window.location.reload()}>
              {t('Opnieuw laden', 'Neu laden')}
            </button>
          </div>
        </section>
      )}
      {phase === 'failed' && (
        <div className="version-notice" role="alert">
          {t(
            'Je wijzigingen zijn nog niet bewaard. Controleer je verbinding.',
            'Änderungen noch nicht gespeichert. Überprüfe deine Verbindung.',
          )}{' '}
          <button className="mini-link" onClick={() => save('save')}>
            {t('Opnieuw proberen', 'Erneut versuchen')}
          </button>
        </div>
      )}
      <div className="studio-toolbar">
        <button
          type="button"
          className="studio-assistant"
          aria-pressed={showAssistant}
          aria-label={t('Braini: scan of vraag AI', 'Braini: scannen oder KI fragen')}
          onClick={() => {
            setShowAssistant(!showAssistant);
          }}
        >
          <WandSparkles size={16} />
          <span>Braini</span>
        </button>
        <button type="button" aria-label={t('Sjablonen', 'Vorlagen')} onClick={() => setDialog('templates')}>
          <LayoutTemplate size={16} />
          <span>{t('Sjablonen', 'Vorlagen')}</span>
        </button>
        <button
          type="button"
          title={t('Ondertekenen', 'Unterschreiben')}
          aria-label={t('Ondertekenen', 'Unterschreiben')}
          onClick={startSigning}
        >
          <Signature size={17} />
          <span>{t('Ondertekenen', 'Unterschreiben')}</span>
        </button>
        <span className="studio-spacer" />
        <button
          type="button"
          className="check-quick"
          data-ready={score === 3}
          onClick={() => setDialog('check')}
        >
          <ListChecks size={17} />
          <span>{t('Briefcheck', 'Prüfen')}</span> <small>{score}/3</small>
        </button>
        <button
          type="button"
          className="preview-open"
          aria-label={t('Voorbeeld: afdrukvoorbeeld', 'Vorschau: Druckvorschau')}
          onClick={() => setDialog('preview')}
        >
          <Eye size={16} />
          <span>{t('Voorbeeld', 'Vorschau')}</span>
        </button>
      </div>
      <div className="writer-grid">
        <div className="writer-controls">
          <div hidden={!showAssistant}>
            <DraftAssistant
              start={mode}
              guest={guest}
              doc={doc}
              profile={profile}
              contact={contact}
              onChange={update}
              onResult={propose}
            />
          </div>
          <div className="cb-card writer-card" ref={editor}>
            <div className="doc-setting">
              <h2>
                <FilePenLine size={17} />
                {t('Mijn brief', 'Mein Brief')}
              </h2>
              {!showAssistant && <DocLanguage value={doc.locale} onChange={(locale) => update({ locale })} />}
            </div>
            {langInfo && (
              <p className="notice" role="status">
                {langInfo === 'party'
                  ? t(
                      'Adres gewijzigd. Controleer ook de namen en persoonsgegevens in je eigen brieftekst.',
                      'Adresse geändert. Prüfe auch Namen und persönliche Angaben in deinem eigenen Brieftext.',
                    )
                  : langInfo === 'template'
                    ? t(
                        'De standaardtekst is omgezet. Je ingevulde gegevens zijn niet vertaald.',
                        'Der Vorlagentext wurde gewechselt. Deine Eingaben wurden nicht übersetzt.',
                      )
                    : t(
                        'Alleen de datum en nieuwe concepten volgen de gekozen taal. Je eigen tekst is niet vertaald.',
                        'Nur Datum und neue Entwürfe folgen der gewählten Sprache. Dein eigener Text wurde nicht übersetzt.',
                      )}
              </p>
            )}
            <FieldHelp doc={doc} apply={update} />
            {registered && (
              <label className="form-label">
                {t('Documentnaam', 'Dokumentname')}
                <input
                  value={doc.title}
                  onChange={(e) => update({ title: e.target.value })}
                  maxLength={240}
                  placeholder={t('Standaard je onderwerp', 'Standardmäßig der Betreff')}
                />
              </label>
            )}
            <div className="address-unit" ref={details}>
              <button
                type="button"
                className="address-toggle"
                aria-expanded={showAddress}
                onClick={() => setShowAddress(!showAddress)}
              >
                <BookUser size={17} />
                {t('Afzender en ontvanger', 'Absender und Empfänger')}
                <ChevronDown size={16} />
              </button>
              {showAddress && (
                <div className="address-fields">
                  {address(true)}
                  {address(false)}
                </div>
              )}
            </div>
            <label className="form-label">
              {t('Onderwerp', 'Betreff')}
              <input
                value={doc.subject}
                onChange={(e) => update({ subject: e.target.value })}
                maxLength={240}
                placeholder={t('Waar gaat de brief over?', 'Worum geht es?')}
              />
            </label>
            <label className="form-label">
              {t('Brieftekst', 'Brieftext')}
              <textarea
                aria-label={t('Brieftekst', 'Brieftext')}
                ref={bodyInput}
                value={doc.body}
                onChange={(e) => update({ body: e.target.value })}
                maxLength={30000}
                rows={10}
                placeholder={de ? 'Sehr geehrte Damen und Herren,' : 'Geachte heer, mevrouw,'}
              />
            </label>
            <div className="studio-signature" data-active={!!doc.signature}>
              <button type="button" onClick={startSigning}>
                <PenLine size={17} />
                <span>{t('Handtekening', 'Unterschrift')}</span>
                {doc.signature ? (
                  <MarkPreview value={doc.signature} />
                ) : (
                  <small>{t('Toevoegen', 'Hinzufügen')} +</small>
                )}
              </button>
              {!!doc.signature && (
                <button
                  className="erase-mark"
                  aria-label={t('Handtekening verwijderen', 'Unterschrift entfernen')}
                  title={t('Handtekening verwijderen', 'Unterschrift entfernen')}
                  type="button"
                  onClick={() => update({ signature: '' })}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
            {changedSignature && (
              <p className="notice" role="alert">
                {t(
                  'Je brief is gewijzigd. Plaats je handtekening opnieuw als je klaar bent.',
                  'Dein Brief wurde geändert. Unterschreibe nach dem Bearbeiten erneut.',
                )}
              </p>
            )}
            {registered && !createdTask && (
              <div className="schedule-doc">
                <label>
                  <CalendarDays size={17} />
                  {t('Taak in agenda zetten', 'Im Kalender eintragen')}
                  <input
                    type="checkbox"
                    checked={showReminder}
                    onChange={(e) => setShowReminder(e.target.checked)}
                  />
                </label>
                {showReminder ? (
                  <div className="field-grid mt-4">
                    <p className="form-span text-xs text-mute">
                      {t(
                        'Klik op Opslaan om de taak toe te voegen.',
                        'Klicke auf Speichern, um die Aufgabe hinzuzufügen.',
                      )}
                    </p>
                    <label className="form-label">
                      {t('Actiedatum', 'Fällig am')}
                      <input
                        type="date"
                        value={doc.deadlineHint}
                        onChange={(e) => update({ deadlineHint: e.target.value })}
                      />
                    </label>
                    <label className="form-label">
                      {t('Herinnering', 'Erinnerung')}
                      <select value={reminder} onChange={(e) => setReminder(Number(e.target.value))}>
                        {[0, 1, 3, 7, 14].map((n) => (
                          <option value={n} key={n}>
                            {n === 0
                              ? t('Op de dag', 'Am selben Tag')
                              : n === 1
                                ? t('1 dag vooraf', '1 Tag vorher')
                                : t(`${n} dagen vooraf`, `${n} Tage vorher`)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : (
                  doc.deadlineHint && (
                    <p className="mt-2 text-xs text-mute">
                      {doc.deadlineHint} ·{' '}
                      {t('Controleer de datum in het origineel.', 'Prüfe das Datum im Original.')}
                    </p>
                  )
                )}
              </div>
            )}
            {createdTask && (
              <Link className="mini-link" href="/agenda">
                {t('Taak staat in de agenda', 'Im Kalender eingetragen')} <ArrowUpRight size={14} />
              </Link>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="writer-actions">
              {registered && (
                <button disabled={!!busy} className="cb-btn cb-btn-ink" onClick={() => save('save')}>
                  {busy === 'save' ? <LoaderCircle className="animate-spin" size={16} /> : <Save size={16} />}
                  {t('Opslaan', 'Speichern')}
                </button>
              )}
              {registered && (
                <button disabled={!!busy} className="cb-btn cb-btn-violet" onClick={() => save('post')}>
                  <Send size={16} />
                  {t('Per post', 'Per Post')}
                </button>
              )}
              <button
                disabled={!!busy}
                className={`cb-btn ${registered ? 'cb-btn-ghost' : 'cb-btn-violet'}`}
                onClick={() => download()}
              >
                <Download size={16} />
                {t('Download pdf', 'PDF-Download')}
              </button>
              <button disabled={!!busy} className="cb-btn cb-btn-ghost" onClick={() => save('mail')}>
                <Mail size={16} />
                {t('E-mail', 'E-Mail')}
              </button>
            </div>
            {activeId && (
              <button
                className="mt-1 inline-flex items-center justify-center gap-2 text-xs font-bold text-danger"
                onClick={() => setDialog('delete')}
              >
                <Trash2 size={14} />
                {t('Brief verwijderen', 'Brief löschen')}
              </button>
            )}
            {guest && (
              <button
                className="cb-btn cb-btn-ink min-h-12 w-full"
                type="button"
                disabled={!!busy}
                onClick={() => {
                  if (!doc.body.trim()) {
                    setError(t('Vul eerst de brieftekst in.', 'Füge zuerst den Brieftext hinzu.'));
                    return;
                  }
                  setError('');
                  setDialog('keep');
                }}
              >
                <Save size={16} />
                {t('Opslaan en verder', 'Speichern und weiter')} <ArrowRight size={15} />
              </button>
            )}
          </div>
        </div>
        <aside className="writer-preview">
          <div>
            <A4Preview {...doc} />
            <button type="button" className="preview-readiness" onClick={() => setDialog('check')}>
              <ListChecks size={16} />
              {score === 3
                ? t('Alle punten gecontroleerd', 'Alle Punkte geprüft')
                : t(`Briefcheck · ${score} van 3 punten`, `Briefprüfung · ${score} von 3 Punkten`)}
              <ArrowRight size={14} />
            </button>
            <p>
              {t(
                'Controleer de tekst en adressen vóór verzending.',
                'Prüfe Text und Adressen vor dem Versand.',
              )}
            </p>
          </div>
        </aside>
      </div>
      {dialog === 'templates' && (
        <TemplatePicker
          initial={doc.locale}
          close={() => setDialog('')}
          onChoose={(item, language) => propose(fromTemplate(item, language, profile, contact))}
        />
      )}
      {dialog === 'signature' && (
        <SignaturePad
          value={doc.signature}
          name={doc.senderName}
          demo={!!user?.demo && registered}
          apply={(signature) => {
            update({ signature });
            setDialog('');
          }}
          close={() => setDialog('')}
        />
      )}
      {dialog === 'check' && <LetterCheck doc={doc} go={jump} close={() => setDialog('')} />}
      {dialog === 'history' && activeId && automatic && (
        <HistoryDialog id={activeId} restore={restore} close={() => setDialog('')} />
      )}
      {dialog === 'unfinished' && (
        <Modal
          title={t('Nog niet alle velden zijn ingevuld', 'Noch offene Felder')}
          onClose={() => setDialog('')}
        >
          <p className="text-sm leading-relaxed text-mute">
            {t(
              'Tekst tussen blokhaken verschijnt ook in de pdf. Maak de brief af of download hem als concept.',
              'Text in Klammern erscheint auch im PDF. Vervollständige den Brief oder lade den Entwurf herunter.',
            )}
          </p>
          <div className="modal-actions">
            <button
              type="button"
              className="cb-btn cb-btn-ghost"
              onClick={() => {
                setDialog('');
                void download(true);
              }}
            >
              {t('Toch downloaden', 'Trotzdem laden')}
            </button>
            <button type="button" className="cb-btn cb-btn-violet" onClick={() => jump('fields')}>
              {t('Naar invulhulp', 'Zur Ausfüllhilfe')}
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'preview' && (
        <Modal title={t('Afdrukvoorbeeld', 'Druckvorschau')} onClose={() => setDialog('')} wide>
          <A4Preview {...doc} />
          <div className="modal-actions">
            <button className="cb-btn cb-btn-ghost" onClick={() => setDialog('')}>
              {t('Bewerken', 'Bearbeiten')}
            </button>
            <button className="cb-btn cb-btn-violet" disabled={!doc.body.trim()} onClick={() => download()}>
              <Download size={16} />
              PDF
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'keep' && guest && (
        <KeepDraft letter={doc} method={params.get('method')} close={() => setDialog('')} />
      )}
      {dialog === 'mail' && (
        <MailLetter
          id={mailId}
          revision={revision}
          letter={doc}
          email={contact?.email}
          onClose={() => setDialog('')}
        />
      )}
      {dialog === 'replace' && suggestion && (
        <Modal
          title={t('Huidige tekst vervangen?', 'Aktuellen Text ersetzen?')}
          onClose={() => setDialog('')}
        >
          <p className="text-sm text-mute">
            {t(
              'Het nieuwe concept vervangt je huidige tekst en onderwerp.',
              'Der neue Entwurf ersetzt den bisherigen Text und Betreff.',
            )}
          </p>
          <div className="modal-actions">
            <button className="cb-btn cb-btn-ghost" onClick={() => setDialog('')}>
              {t('Annuleren', 'Abbrechen')}
            </button>
            <button className="cb-btn cb-btn-violet" onClick={() => applySuggestion(suggestion)}>
              {t('Vervangen', 'Ersetzen')}
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'delete' && activeId && (
        <Confirm
          name={doc.title || doc.subject}
          onAccept={async () => {
            await remove();
            router.replace('/brieven');
          }}
          onClose={() => setDialog('')}
        />
      )}
    </div>
  );
}
