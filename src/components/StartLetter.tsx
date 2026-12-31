'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useId, useRef } from 'react';
import { ArrowRight, ArrowUpRight, ChevronRight, X } from 'lucide-react';
import { useOffice } from './OfficeProvider';
import { AppIcon } from './Apps';
import './start-letter.css';

export function StartLetter() {
  const { user, t, premium } = useOffice();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const options = [
    {
      icon: 'fountain_pen',
      title: t('Zelf schrijven', 'Selbst schreiben'),
      hint: t('Begin met een blanco brief.', 'Mit einem leeren Brief beginnen.'),
      path: '/gratis?start=write',
    },
    {
      icon: 'scan',
      title: t('Brief scannen', 'Brief scannen'),
      hint: premium
        ? t('Camera, foto’s of pdf · tot 10 pagina’s.', 'Kamera, Fotos oder PDF · bis zu 10 Seiten.')
        : t('Camera, foto’s of pdf · demo van 1 pagina.', 'Kamera, Fotos oder PDF · Demo mit 1 Seite.'),
      path: '/scanner',
    },
    {
      icon: 'templates',
      title: t('Sjabloon kiezen', 'Vorlage wählen'),
      hint: t('18 voorbeelden in het Nederlands en Duits.', '18 Vorlagen auf Deutsch und Niederländisch.'),
      path: '/sjablonen',
    },
    {
      icon: 'ai',
      title: t('Schrijf met Braini', 'Schreibe mit Braini'),
      hint: t('Probeer de assistent met een voorbeeld.', 'Den Assistenten mit einem Beispiel testen.'),
      path: '/gratis?start=ai',
    },
  ];
  function close() {
    dialog.current?.close();
  }
  if (user)
    return (
      <Link className="sky-button sky-primary" href="/dashboard">
        Dashboard <ArrowRight size={20} strokeWidth={2.2} />
      </Link>
    );
  return (
    <>
      <button
        className="sky-button sky-primary"
        aria-haspopup="dialog"
        onClick={(event) => {
          dialog.current?.showModal();
          if (event.detail > 0) dialog.current?.focus({ preventScroll: true });
        }}
      >
        {t('Start gratis', 'Gratis starten')} <ArrowRight size={20} strokeWidth={2.2} />
      </button>
      <dialog
        ref={dialog}
        className="start-dialog"
        aria-labelledby={id}
        onClick={(event) => {
          if (event.target === dialog.current) close();
        }}
      >
        <div className="start-choices">
          <header>
            <span>CollaBrains Office</span>
            <h2 id={id}>{t('Hoe wil je beginnen?', 'Wie willst du starten?')}</h2>
            <Image src="/art/signature-studio.svg" width={167} height={167} alt="" unoptimized />
            <button type="button" aria-label={t('Sluiten', 'Schließen')} onClick={close}>
              <X size={17} />
            </button>
          </header>
          <nav aria-label={t('Brief maken', 'Brief erstellen')}>
            {options.map(({ icon, title, hint, path }) => (
              <Link key={icon} href={path} onClick={close}>
                <span className={`start-art start-${icon}`}>
                  <AppIcon name={icon} plain />
                </span>
                <span>
                  <b>{title}</b>
                  <small>{hint}</small>
                </span>
                <ChevronRight size={18} />
              </Link>
            ))}
          </nav>
          <footer>
            <span>{t('Brieven bewaren?', 'Briefe speichern?')}</span>
            <Link href="/login?mode=register" onClick={close}>
              {t('Gratis account aanmaken', 'Kostenlos registrieren')} <ArrowUpRight size={15} />
            </Link>
          </footer>
        </div>
      </dialog>
    </>
  );
}
