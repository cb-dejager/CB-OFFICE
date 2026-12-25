'use client';

import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  ArrowUpRight,
  BookUser,
  CalendarDays,
  CheckCircle,
  ChevronRight,
  FilePlus,
  FileText,
  Package,
  ScanLine,
} from 'lucide-react';
import { useOffice } from './OfficeProvider';
import { Empty } from './UI';
import { AppIcon } from './Apps';
import { formatDay, isDay, localDay, statusName } from '@/lib/office';
import './overview.css';

type Props = {
  documents: { id: string; title: string; recipient: string | null; updated: Date; locale: string | null }[];
  actions: { id: string; title: string; date: string }[];
  counts: number[];
  latest?: { id: string; number: string; name: string; country: string; status: string | null; mode: string };
};
export function Overview({ documents, actions, counts, latest }: Props) {
  const { t, de, user } = useOffice();
  const links = [
    { icon: FileText, title: t('Documenten', 'Dokumente'), href: '/brieven' },
    { icon: CalendarDays, title: t('Open taken', 'Offene Aufgaben'), href: '/agenda' },
    { icon: Package, title: t('Bestellingen', 'Bestellungen'), href: '/bestellingen' },
    { icon: BookUser, title: t('Contacten', 'Kontakte'), href: '/contacten' },
  ];
  const name = user?.name?.split(/\s|@/)[0];
  return (
    <>
      <section className="overview-intro">
        <div>
          <span>CollaBrains Office</span>
          <h1>
            {t('Welkom', 'Willkommen')}
            {name && (
              <>
                , <em>{name}</em>
              </>
            )}
          </h1>
          <p>{t('Wat wil je vandaag versturen?', 'Was möchtest du heute verschicken?')}</p>
          <div className="button-row">
            <Link href="/scanner" className="cb-btn cb-btn-violet">
              <ScanLine size={17} />
              {t('Brief scannen', 'Brief scannen')}
            </Link>
            <Link href="/brieven/nieuw" className="cb-btn">
              <FilePlus size={17} />
              {t('Blanco brief', 'Leerer Brief')}
            </Link>
          </div>
        </div>
        <Image src="/art/office-files.svg" alt="" unoptimized priority width={368} height={368} />
      </section>
      <section className="overview-stats">
        {links.map(({ icon: Icon, title, href }, i) => (
          <Link key={href} href={href} className="cb-card cb-card-hover">
            <div>
              <Icon size={19} />
              <ArrowUpRight size={17} />
            </div>
            <b>{counts[i]}</b>
            <p>{title}</p>
          </Link>
        ))}
      </section>
      {latest && (
        <Link className="overview-shipment cb-card cb-card-hover" href={`/bestellingen/${latest.id}`}>
          <AppIcon name="orders" />
          <div>
            <small>
              {t('Laatste bestelling', 'Letzte Bestellung')} · {latest.number}
            </small>
            <b>
              {latest.name} · {latest.country}
            </b>
          </div>
          <span className="cb-chip cb-chip-violet">
            {latest.mode !== 'live' && latest.status !== 'test' ? 'Test · ' : ''}
            {statusName(latest.status, de)}
          </span>
          <ArrowUpRight className="text-mute" size={18} />
        </Link>
      )}
      <div className="overview-panels">
        <section className="cb-card">
          <div className="overview-panel-header">
            <h2>{t('Recente documenten', 'Letzte Dokumente')}</h2>
            <Link className="mini-link" href="/brieven">
              {t('Alle', 'Alle')} <ArrowRight size={15} />
            </Link>
          </div>
          {documents.map((doc) => (
            <Link key={doc.id} className="list-line" href={`/brieven/${doc.id}`}>
              <span className="soft-icon">
                <FileText size={19} />
              </span>
              <div className="short-title">
                <b>{doc.title}</b>
                <small>
                  {[doc.recipient, formatDay(doc.updated, de, false), doc.locale?.toUpperCase()]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              <ChevronRight size={16} className="text-mute" />
            </Link>
          ))}
          {!documents.length && (
            <Empty icon={FileText} title={t('Nog geen brieven', 'Noch keine Briefe')}>
              <Link className="mini-link" href="/sjablonen">
                {t('Begin met een sjabloon', 'Mit einer Vorlage starten')} <ArrowRight size={15} />
              </Link>
            </Empty>
          )}
        </section>
        <section className="cb-card">
          <div className="overview-panel-header">
            <h2>{t('Binnenkort', 'Demnächst')}</h2>
            <Link className="mini-link" href="/agenda">
              {t('Agenda', 'Kalender')} <ArrowRight size={15} />
            </Link>
          </div>
          {actions.map((a) => (
            <Link className="list-line" key={a.id} href={`/agenda?task=${a.id}`}>
              <span className="soft-icon">
                <CalendarDays size={19} />
              </span>
              <div className="short-title">
                <b>{a.title}</b>
                <small>
                  {isDay(a.date) ? formatDay(a.date, de) : a.date}
                  {a.date < localDay() ? ' · ' + t('Verlopen', 'Überfällig') : ''}
                </small>
              </div>
              <ChevronRight size={16} className="text-mute" />
            </Link>
          ))}
          {!actions.length && (
            <Empty icon={CheckCircle} title={t('Geen openstaande taken', 'Keine offenen Aufgaben')}>
              <Link className="mini-link" href="/agenda?new=1">
                {t('Taak plannen', 'Aufgabe planen')} <ArrowRight size={15} />
              </Link>
            </Empty>
          )}
        </section>
      </div>
    </>
  );
}
