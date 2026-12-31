'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  Check,
  Clipboard,
  Download,
  Eye,
  LockKeyhole,
  MailCheck,
  Printer,
  RefreshCw,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import type { Order } from '@/lib/office';
import { formatDay, isTest, orderMail, statusName } from '@/lib/office';
import { euros, postCarrier, routeName, trackingLink } from '@/lib/post';
import { downloadPdf } from '@/lib/printing';
import { Flag } from './BrandHeader';
import { ServiceRating } from './ServiceRating';
import { A4Preview } from './A4Preview';
import { useOffice } from './OfficeProvider';
import { api, Modal } from './UI';
import './shipment.css';
import './braini-note.css';

type PaymentAction = 'refresh' | 'resume' | 'cancel';
function timestamp(date: string, de: boolean) {
  return new Intl.DateTimeFormat(de ? 'de-DE' : 'nl-NL', {
    timeZone: 'Europe/Amsterdam',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));
}

export function ShipmentDetails({ initial, returned }: { initial: Order; returned: boolean }) {
  const { t, de } = useOffice();
  const [order, setOrder] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState('');
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const pending = order.status === 'pending';
  const processing = order.status === 'processing';
  const inactive = ['failed', 'cancelled', 'expired'].includes(order.status || '');
  const test = isTest(order);
  const link = trackingLink(order.recipientCountry, order.trackingCode, order.recipientAddress);
  const carrier = postCarrier(order.recipientCountry);
  const endpoint = `orders/${order.id}`;
  const validCheckout = order.checkoutMode !== 'preview';
  const step = inactive
    ? -1
    : order.sentAt || order.status === 'sent'
      ? 3
      : order.printedAt || order.status === 'printed'
        ? 2
        : order.paidAt || order.status === 'test' || order.status === 'paid'
          ? 1
          : 0;
  const steps = [
    { name: t('Bestelling geplaatst', 'Bestellung aufgegeben'), date: order.createdAt, icon: MailCheck },
    {
      name: validCheckout
        ? t('Betaling ontvangen', 'Zahlung eingegangen')
        : t('Testorder bevestigd', 'Testauftrag bestätigt'),
      date: validCheckout ? order.paidAt : order.createdAt,
      icon: Wallet,
    },
    { name: t('Geprint en ingepakt', 'Gedruckt und verpackt'), date: order.printedAt, icon: Printer },
    { name: t('Afgegeven bij ', 'Übergeben an ') + carrier, date: order.sentAt, icon: Truck },
  ];
  const description = inactive
    ? t('Deze bestelling wordt niet verzonden.', 'Diese Bestellung wird nicht versendet.')
    : test && step === 3
      ? t(
          'De afgifte is gesimuleerd. De test is afgerond.',
          'Die Übergabe wurde simuliert. Der Test ist abgeschlossen.',
        )
      : test && step === 2
        ? t(
            'De proefdruk is bevestigd. De afgifte kan nu worden gesimuleerd.',
            'Der Probedruck ist bestätigt. Die Übergabe kann jetzt simuliert werden.',
          )
        : test && step === 1
          ? t(
              'De brief staat in de wachtrij voor proefdrukken.',
              'Der Brief ist in der Warteschlange für Probedrucke.',
            )
          : step === 3
            ? t(
                'Je brief is afgegeven. Raadpleeg de vervoerder voor de bezorgstatus.',
                'Dein Brief wurde übergeben. Den Zustellstatus erfährst du beim Versanddienst.',
              )
            : step === 2
              ? t(
                  'De printkamer heeft je brief geprint. De volgende stap is afgifte bij de vervoerder.',
                  'Der Brief ist gedruckt. Nun folgt die Übergabe an den Versanddienst.',
                )
              : step === 1
                ? t(
                    'Je brief staat klaar in de printkamer. Hier zie je wanneer de brief wordt afgegeven.',
                    'Dein Brief liegt im Druckraum. Hier siehst du, wann er übergeben wird.',
                  )
                : processing
                  ? t(
                      'De bank verwerkt je betaling. Betaal niet nogmaals.',
                      'Deine Bank bearbeitet die Zahlung. Bitte zahle nicht erneut.',
                    )
                  : t(
                      'Rond je betaling af om je brief in de printwachtrij te zetten.',
                      'Schließe die Zahlung ab, damit dein Brief in den Druckraum gelangt.',
                    );

  useEffect(() => {
    let active = true;
    async function load(verify: boolean) {
      try {
        const data = await (verify
          ? api<{ order: Order }>(`${endpoint}/payment`, 'POST', { action: 'refresh' })
          : api<{ order: Order }>(endpoint));
        if (active) setOrder(data.order);
      } catch {
        if (active && verify) setError(true);
      }
    }
    if (
      returned &&
      ['pending', 'processing'].includes(initial.status || '') &&
      initial.checkoutMode !== 'preview'
    )
      void load(true);
    const poll = () => {
      if (!document.hidden) void load(false);
    };
    const timer = window.setInterval(poll, 25000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [initial, endpoint, returned]);

  async function action(kind: PaymentAction) {
    if (busy) return;
    setBusy(true);
    setError(false);
    setUrl('');
    try {
      const result = await (kind === 'cancel' && !validCheckout
        ? api<{ order: Order; url?: string }>(endpoint, 'PUT', { status: 'cancelled' })
        : validCheckout && (pending || processing)
          ? api<{ order: Order; url?: string }>(`${endpoint}/payment`, 'POST', { action: kind })
          : api<{ order: Order; url?: string }>(endpoint));
      setOrder(result.order);
      if (result.url) {
        if (window.top === window.self) window.location.assign(result.url);
        else setUrl(result.url);
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
      setOpen('');
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(order.orderNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(true);
    }
  }
  const download = () => downloadPdf([orderMail(order)], order.orderNumber).catch(() => setError(true));
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/bestellingen" className="mini-link">
          <ArrowLeft size={16} />
          {t('Bestellingen', 'Bestellungen')}
        </Link>
        <button className="mini-link" onClick={() => action('refresh')} disabled={busy}>
          <RefreshCw className={busy ? 'animate-spin' : ''} size={15} />
          {t('Status vernieuwen', 'Aktualisieren')}
        </button>
      </div>
      <div className="dispatch-heading">
        <div>
          <button onClick={copy} title={t('Kopieer bestelnummer', 'Nummer kopieren')}>
            {order.orderNumber}
            {copied ? <Check size={14} /> : <Clipboard size={14} />}
          </button>
          <h1>
            {test && order.status !== 'test' ? 'Test · ' : ''}
            {statusName(order.status, de)}
          </h1>
          <p>{description}</p>
        </div>
        <Image src="/art/postbox.svg" width={268} height={268} alt="" unoptimized priority />
      </div>
      {returned && !test && (pending || processing || step >= 1) && (
        <div className="braini-note mt-5">
          <Bot size={20} aria-hidden />
          <div>
            {step >= 1 ? (
              <>
                <b>{t('Betaling ontvangen — ik heb je brief.', 'Zahlung erhalten — dein Brief ist da.')}</b>
                <p>
                  {t(
                    'Je hoeft niets meer te doen. Zodra de brief op de post is, stuur ik je een bericht.',
                    'Du musst nichts mehr tun. Sobald der Brief unterwegs ist, melde ich mich.',
                  )}
                </p>
              </>
            ) : (
              <>
                <b>{t('Ik controleer je betaling…', 'Ich prüfe deine Zahlung…')}</b>
                <p>
                  {t(
                    'Dit duurt meestal een paar seconden. Je hoeft niet opnieuw te betalen; deze pagina ververst zichzelf.',
                    'Das dauert meist ein paar Sekunden. Bitte zahle nicht erneut; diese Seite aktualisiert sich selbst.',
                  )}
                </p>
              </>
            )}
          </div>
        </div>
      )}
      {test && (
        <p className="notice mt-5">
          {t(
            'Simulatie: je betaalt niets en deze brief wordt niet fysiek verzonden.',
            'Simulation: keine echte Zahlung und kein physischer Versand.',
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {t(
            'Dat is niet gelukt. Vernieuw de status of probeer het later opnieuw.',
            'Bitte aktualisiere die Ansicht oder versuche es später erneut.',
          )}
        </p>
      )}
      {!test && order.status === 'sent' && order.paidAt && order.sentAt && <ServiceRating order={order} />}
      <div className="shipment-columns">
        <section className="cb-card">
          <h2>{t('Voortgang', 'Verlauf')}</h2>
          <ol className="shipment-steps">
            {steps
              .filter((_, index) => !inactive || index === 0)
              .map(({ name, date, icon: Icon }, index) => (
                <li
                  className={step >= index || index === 0 ? 'past-step' : ''}
                  aria-current={step === index ? 'step' : undefined}
                  key={index}
                >
                  <span>
                    <Icon size={19} />
                  </span>
                  <div>
                    <b>{name}</b>
                    <small>{date ? timestamp(date, de) : '—'}</small>
                  </div>
                  {(step >= index || index === 0) && <Check size={17} />}
                </li>
              ))}
            {inactive && (
              <li>
                <span>
                  <X size={18} />
                </span>
                <div>
                  <b>{statusName(order.status, de)}</b>
                  <small>{timestamp(order.updatedAt, de)}</small>
                </div>
              </li>
            )}
          </ol>
          {order.barcode && (
            <div className="post-tracker">
              <p>{t('Poststuk', 'Sendung')}</p>
              <b>{order.barcode}</b>
              {order.archivedAt && (
                <small className="mt-2 block">
                  {t('Bewaard in je archief.', 'In deinem Archiv gespeichert.')}
                </small>
              )}
              <div className="mt-2 flex flex-wrap gap-4">
                <a
                  className="mini-link"
                  href={`/api/orders/${order.id}/document`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('Brief met code (pdf)', 'Brief mit Code (PDF)')}
                  <ArrowUpRight size={15} />
                </a>
                <a
                  className="mini-link"
                  href={`/api/orders/${order.id}/label`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('Verzendlabel', 'Versandlabel')}
                  <ArrowUpRight size={15} />
                </a>
              </div>
            </div>
          )}
          {step === 3 && order.trackingCode && (
            <div className="post-tracker">
              <p>Track & trace</p>
              <b>{order.trackingCode}</b>
              {link && !test && (
                <a className="mini-link" target="_blank" rel="noreferrer" href={link}>
                  {t('Volgen bij', 'Verfolgen bei')} {carrier}
                  <ArrowUpRight size={15} />
                </a>
              )}
            </div>
          )}
          {pending &&
            (url ? (
              <a className="cb-btn cb-btn-violet w-full" href={url} target="_blank" rel="noreferrer">
                {t('Open Stripe', 'Stripe öffnen')} <ArrowUpRight size={16} />
              </a>
            ) : (
              <button
                className="cb-btn cb-btn-violet w-full"
                disabled={busy}
                onClick={() => action('resume')}
              >
                <LockKeyhole size={15} />
                {t('Verder met betalen', 'Zahlung fortsetzen')}
              </button>
            ))}
          {(pending || order.status === 'test') && (
            <button
              className="mt-4 text-sm font-bold text-danger"
              disabled={busy}
              onClick={() => setOpen('cancel')}
            >
              {t('Bestelling annuleren', 'Bestellung stornieren')}
            </button>
          )}
          {inactive && order.letterId && (
            <Link
              href={`/checkout?letterId=${order.letterId}&method=${order.shippingMethod}`}
              className="cb-btn cb-btn-violet"
            >
              {t('Opnieuw bestellen', 'Erneut bestellen')}
            </Link>
          )}
        </section>
        <section className="cb-card">
          <h2>{t('Je zending', 'Deine Sendung')}</h2>
          <div className="shipment-address">
            <Flag country={order.recipientCountry} />
            <div>
              <b>{order.recipientName}</b>
              <p>{order.recipientAddress}</p>
            </div>
          </div>
          <dl>
            {[
              [t('Besteld op', 'Bestellt am'), formatDay(order.createdAt, de)],
              [t('Verzendwijze', 'Versandart'), routeName(order.shippingMethod, de)],
              [t('Vervoerder', 'Versanddienst'), carrier],
              [t('Afdruk', 'Druck'), `${order.pageCount} × A4`],
              ...(orderMail(order).signature
                ? [[t('Handtekening', 'Unterschrift'), t('Inbegrepen', 'Enthalten')]]
                : []),
              [t('Totaal', 'Gesamt'), euros(order.priceCents || 0, de)],
            ].map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="button-row">
            <button className="cb-btn cb-btn-ghost" onClick={() => setOpen('preview')}>
              <Eye size={15} />
              {t('Voorbeeld', 'Vorschau')}
            </button>
            <button className="cb-btn cb-btn-ink" onClick={download}>
              <Download size={15} /> PDF
            </button>
          </div>
        </section>
      </div>
      {open === 'preview' && (
        <Modal title={order.orderNumber} onClose={() => setOpen('')} wide>
          <A4Preview {...orderMail(order)} />
          <div className="modal-actions">
            <button className="cb-btn cb-btn-ink" onClick={download}>
              <Download size={16} />
              PDF
            </button>
          </div>
        </Modal>
      )}
      {open === 'cancel' && (
        <Modal title={t('Bestelling annuleren?', 'Bestellung stornieren?')} onClose={() => setOpen('')}>
          <p className="text-sm leading-relaxed text-mute">
            {t(
              'De bestelling wordt alleen geannuleerd als de betaling nog niet is verwerkt. Je document blijft bewaard.',
              'Die Bestellung wird nur storniert, wenn noch keine Zahlung eingegangen ist. Dein Dokument bleibt gespeichert.',
            )}
          </p>
          <div className="modal-actions">
            <button className="cb-btn cb-btn-ghost" onClick={() => setOpen('')}>
              {t('Terug', 'Zurück')}
            </button>
            <button className="cb-btn cb-btn-danger" disabled={busy} onClick={() => action('cancel')}>
              {t('Bevestigen', 'Bestätigen')}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
