'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CircleHelp,
  FilePenLine,
  Headphones,
  LockKeyhole,
  MessageCircle,
  PackageSearch,
  Phone,
  RotateCcw,
  ScanLine,
  Wallet,
  X,
} from 'lucide-react';
import { helpReply, helpTopic, type BrainiTopic } from '@/lib/braini';
import { supportSite, type OfficeContact } from '@/lib/office-contact';
import { useOffice } from './OfficeProvider';
import { BrainiDraft } from './BrainiDraft';
import './braini.css';

const robot = '/logo/collabrains-partner-api-icon-512.png';
const BrainiContext = createContext<() => void>(() => {});

const ContactContext = createContext<OfficeContact>({ phone: null, whatsapp: null });

export function BusinessLinks() {
  const contact = useContext(ContactContext);
  const { t } = useOffice();
  return (
    <>
      {contact.phone && (
        <a href={contact.phone}>
          <Phone size={15} />
          {t('Bel ons', 'Anrufen')}
        </a>
      )}
      {contact.whatsapp && (
        <a href={contact.whatsapp} target="_blank" rel="noreferrer">
          <MessageCircle size={15} />
          WhatsApp
        </a>
      )}
    </>
  );
}

type Turn = { question: string; topic: BrainiTopic; draft?: string };

export function BrainiHello() {
  const { t } = useOffice();
  const open = useContext(BrainiContext);
  return (
    <button
      className="braini-hello"
      type="button"
      onClick={open}
      aria-haspopup="dialog"
      aria-label={t(
        'Hoi, ik ben Braini! Kan ik je helpen? Chat met Braini',
        'Hallo, ich bin Braini! Kann ich dir helfen? Mit Braini chatten',
      )}
    >
      <span className="braini-bubble">
        <strong>
          {t('Hoi, ik ben ', 'Hallo, ich bin ')}
          <em>Braini!</em>
        </strong>
        <span>
          {t('Kan ik je helpen?', 'Kann ich dir helfen?')} <ArrowRight size={14} strokeWidth={2.2} />
        </span>
      </span>
      <span className="braini-portrait">
        <Image src={robot} width={148} height={148} priority alt="" unoptimized />
      </span>
    </button>
  );
}

export function AskBraini() {
  const open = useContext(BrainiContext);
  const { t } = useOffice();
  return (
    <button type="button" onClick={open} className="braini-ask" aria-haspopup="dialog">
      {t('Vraag het Braini', 'Frag Braini')} <MessageCircle size={15} />
    </button>
  );
}

export function BrainiHost({ children, contact }: { children: ReactNode; contact: OfficeContact }) {
  const { t, de, ai, user } = useOffice();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const history = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const last = turns.at(-1);
  const takingBrief = last?.topic === 'write' && !last.draft;
  const studio = user ? '/generator' : '/gratis';
  const showFab =
    pathname === '/'
      ? scrolled
      : !/^\/(?:gratis|generator|brieven|checkout|scanner|admin)(?:\/|$)/.test(pathname);
  useEffect(() => {
    if (pathname !== '/') return;
    const update = () =>
      setScrolled((document.querySelector('.braini-hello')?.getBoundingClientRect().bottom ?? 1) < 0);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [pathname]);
  useEffect(() => {
    dialog.current?.close();
  }, [pathname]);
  useEffect(() => {
    if (!open || !history.current) return;
    history.current.scrollTop = history.current.scrollHeight;
  }, [open, turns]);
  const launch = () => {
    setOpen(true);
    dialog.current?.showModal();
    if (window.matchMedia('(pointer: fine)').matches) input.current?.focus();
  };
  function close() {
    dialog.current?.close();
  }
  function clear() {
    setTurns([]);
    setQuestion('');
    input.current?.focus();
  }
  function ask(value: string, quick?: BrainiTopic) {
    const q = value.trim();
    if (!q) return;
    const suggested = quick || helpTopic(q);
    const draft =
      !quick &&
      ((takingBrief && !q.endsWith('?') && !['contact', 'legal'].includes(suggested)) ||
        (suggested === 'write' && q.length > 32 && !q.endsWith('?')))
        ? q
        : undefined;
    setTurns((before) => [...before.slice(-11), { question: q, topic: draft ? 'write' : suggested, draft }]);
    setQuestion('');
  }
  const topics = [
    ['scan', t('Document scannen', 'Dokument scannen'), ScanLine],
    ['write', t('Brief schrijven', 'Brief schreiben'), FilePenLine],
    ['price', t('Wat kost het?', 'Was kostet es?'), Wallet],
    ['tracking', t('Mijn post volgen', 'Post verfolgen'), PackageSearch],
    ['contact', t('Contact', 'Kontakt'), Headphones],
  ] as const;
  function followUp({ topic }: Turn) {
    const action = (href: string, label: string) => (
      <Link className="braini-link" href={href} onClick={close}>
        {label} <ArrowRight size={15} />
      </Link>
    );
    switch (topic) {
      case 'write':
        return (
          <>
            {action(`${studio}?start=ai`, t('Open Briefstudio', 'Briefstudio öffnen'))}
            {action('/sjablonen', t('Kies een sjabloon', 'Vorlage wählen'))}
          </>
        );
      case 'scan':
      case 'pdf':
        return action('/scanner', t('Open scanner', 'Scanner öffnen'));
      case 'template':
        return action('/sjablonen', t('Bekijk sjablonen', 'Vorlagen ansehen'));
      case 'delivery':
      case 'price':
        return action('/#tarieven', t('Bekijk tarieven', 'Preise ansehen'));
      case 'tracking':
        return action('/pakket', t('Post volgen', 'Sendung verfolgen'));
      case 'sign':
        return action(`${studio}?start=write`, t('Brief maken', 'Brief erstellen'));
      case 'privacy':
        return action('/juridisch', t('Privacy lezen', 'Datenschutz lesen'));
      case 'account':
        return user
          ? action('/profiel', t('Mijn gegevens', 'Meine Daten'))
          : action('/login', t('Inloggen', 'Anmelden'));
      case 'unknown':
      case 'contact':
        return (
          <>
            <a className="braini-link" rel="noreferrer" target="_blank" href={supportSite}>
              CollaBrains Support <ArrowUpRight size={15} />
            </a>
            <div className="braini-contacts">
              <BusinessLinks />
            </div>
          </>
        );
      default:
        return null;
    }
  }
  return (
    <ContactContext.Provider value={contact}>
      <BrainiContext.Provider value={launch}>
        {children}
        {showFab && (
          <button
            className="braini-fab no-print"
            type="button"
            onClick={launch}
            aria-haspopup="dialog"
            aria-label={t('Vraag het Braini', 'Frag Braini')}
          >
            <Image src={robot} alt="" width={68} height={68} />
            <span>
              <MessageCircle size={15} />
            </span>
          </button>
        )}
        <dialog
          ref={dialog}
          className="braini-chat no-print"
          aria-labelledby="braini-title"
          onClose={() => setOpen(false)}
          onClick={(e) => {
            if (e.target === dialog.current) close();
          }}
        >
          <div className="braini-panel">
            <header>
              <Image src={robot} alt="" width={54} height={54} />
              <div>
                <h2 id="braini-title">Braini</h2>
                <span>{t('Je Office-assistent', 'Dein Office-Assistent')}</span>
              </div>
              {!!turns.length && (
                <button
                  type="button"
                  onClick={clear}
                  aria-label={t('Gesprek wissen', 'Gespräch löschen')}
                  title={t('Gesprek wissen', 'Gespräch löschen')}
                >
                  <RotateCcw size={17} />
                </button>
              )}
              <button type="button" onClick={close} aria-label={t('Chat sluiten', 'Chat schließen')}>
                <X size={20} />
              </button>
            </header>
            <div className="braini-history" ref={history} role="log" aria-live="polite">
              <div className="braini-reply">{helpReply('start', de, ai)}</div>
              {turns.map((turn, i) => (
                <div key={`${i}:${turn.question}`}>
                  <div className="braini-question">{turn.question}</div>
                  <div className="braini-reply">
                    {turn.draft ? (
                      <BrainiDraft instruction={turn.draft} close={close} />
                    ) : (
                      <>
                        {helpReply(turn.topic, de, ai)}
                        {followUp(turn)}
                      </>
                    )}
                  </div>
                </div>
              ))}
              {!turns.length ? (
                <div className="braini-choices">
                  {topics.map(([key, text, Icon]) => (
                    <button key={key} type="button" onClick={() => ask(text, key)}>
                      <Icon size={17} />
                      {text}
                    </button>
                  ))}
                </div>
              ) : (
                <button className="braini-more" type="button" onClick={clear}>
                  <CircleHelp size={15} />
                  {t('Andere vraag', 'Andere Frage')}
                </button>
              )}
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                ask(question);
              }}
            >
              <div>
                <input
                  ref={input}
                  type="text"
                  autoComplete="off"
                  maxLength={700}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  aria-label={t('Vraag aan Braini', 'Frage an Braini')}
                  placeholder={
                    takingBrief
                      ? t('Waar gaat je brief over?', 'Worum geht es?')
                      : t('Stel je vraag…', 'Stelle deine Frage…')
                  }
                />
                <button
                  type="submit"
                  disabled={!question.trim()}
                  aria-label={t('Verstuur vraag', 'Frage senden')}
                >
                  <ArrowUp size={20} />
                </button>
              </div>
              <p>
                <LockKeyhole size={12} />
                {ai
                  ? t('Je kiest zelf wat je met AI deelt.', 'Du wählst, was du mit der KI teilst.')
                  : t('Je hulpchat blijft in dit tabblad.', 'Dein Hilfechat bleibt in diesem Tab.')}
              </p>
            </form>
          </div>
        </dialog>
      </BrainiContext.Provider>
    </ContactContext.Provider>
  );
}
