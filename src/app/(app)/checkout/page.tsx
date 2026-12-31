'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Check,
  Bot,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  Signature,
  LoaderCircle,
  LockKeyhole,
  Mail,
  MailCheck,
  MapPin,
  Pencil,
  Printer,
} from 'lucide-react';
import { Flag } from '@/components/BrandHeader';
import { useOffice } from '@/components/OfficeProvider';
import { A4Preview } from '@/components/A4Preview';
import { Loading, Modal, PageHead, api } from '@/components/UI';
import { type Letter, type Order } from '@/lib/office';
import { euros, postCarrier, priceFor, printWarnings, routeName, type Shipping } from '@/lib/post';
import { pageRates } from '@/lib/pricing';
import { previewPages } from '@/lib/printing';
import { completeAddress } from '@/lib/drafts';
import './checkout.css';
import '@/components/braini-note.css';

const methods = ['iDEAL', 'PayPal', 'SEPA', 'Card'];

function Checkout({ id, initial }: { id: string; initial: Shipping }) {
  const { t, locale, de, checkout } = useOffice();
  const router = useRouter();
  const [letter, setLetter] = useState<Letter>();
  const [missing, setMissing] = useState(false);
  const [option, setOption] = useState<Shipping>(initial);
  const [method, setMethod] = useState('iDEAL');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [message, setMessage] = useState('');
  const [existing, setExisting] = useState('');
  const [order, setOrder] = useState<Order>();
  const [redirect, setRedirect] = useState('');
  const attempt = useRef('');
  const simulated = checkout === 'preview';
  // Het aantal pagina's bepaalt de prijs; de A4-preview rekent dezelfde indeling
  // als de printer, dus die telling is de echte.
  const [pages, setPages] = useState(1);
  const price = priceFor(letter?.recipientCountry, option, pages);
  const total = euros(price.cents, de);
  const rate = pageRates[price.carrier][option];
  useEffect(() => {
    if (!id) return;
    let active = true;
    api<{ letter: Letter }>(`letters/${id}`)
      .then(({ letter }) => {
        if (active) setLetter(letter);
      })
      .catch(() => {
        if (active) setMissing(true);
      });
    return () => {
      active = false;
    };
  }, [id]);
  useEffect(() => {
    if (!letter) return;
    let alive = true;
    previewPages(letter)
      .then((sheets) => {
        if (alive) setPages(sheets.length);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [letter]);

  async function submit() {
    if (!letter || busy || redirect) return;
    setMessage('');
    setExisting('');
    setBusy(true);
    try {
      attempt.current ||= crypto.randomUUID();
      const req = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          letterId: id,
          shippingMethod: option,
          method,
          mode: checkout,
          locale,
          termsAccepted: accepted,
          revision: letter.updatedAt,
          requestKey: attempt.current,
        }),
      });
      const result = await req.json();
      if (!req.ok) {
        if (result.error === 'already-paid') {
          setExisting(result.orderId);
          setMessage(
            t(
              'Deze versie is al besteld. Maak een kopie in Documenten voor een nieuwe verzending.',
              'Diese Version wurde bereits bestellt. Erstelle eine Kopie für einen erneuten Versand.',
            ),
          );
        } else if (result.orderId) {
          setExisting(result.orderId);
          setMessage(
            t(
              'Er is al een bestelling gestart. Open deze om verder te gaan.',
              'Eine Bestellung wurde bereits begonnen. Öffne sie, um fortzufahren.',
            ),
          );
        } else if (req.status === 409)
          setMessage(
            t(
              'De brief of de betaalmodus is veranderd. Vernieuw de pagina en controleer opnieuw.',
              'Brief oder Zahlungsmodus geändert. Lade die Seite neu und prüfe die Angaben.',
            ),
          );
        else if (req.status === 429)
          setMessage(
            t(
              'Te veel pogingen. Probeer het later opnieuw.',
              'Zu viele Versuche. Bitte später erneut probieren.',
            ),
          );
        else
          setMessage(
            t(
              'Bestellen is niet gelukt. Controleer de gegevens en probeer het opnieuw.',
              'Bestellung nicht möglich. Prüfe die Daten und versuche es erneut.',
            ),
          );
        return;
      }
      if (result.url) {
        if (window.self !== window.top) {
          setRedirect(result.url);
          setExisting(result.order.id);
        } else window.location.assign(result.url);
        return;
      }
      if (!simulated) {
        router.replace(`/bestellingen/${result.order.id}`);
        return;
      }
      setOrder(result.order);
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch {
      setMessage(
        t(
          'Verbinding onderbroken. Probeer het opnieuw met dezelfde gegevens.',
          'Verbindung unterbrochen. Bitte mit denselben Daten erneut versuchen.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  if (!id || missing)
    return (
      <section className="cb-card p-8">
        <h1 className="font-display text-2xl">{t('Selecteer een document', 'Dokument wählen')}</h1>
        <Link className="mini-link mt-5" href="/brieven">
          {t('Documenten openen', 'Dokumente öffnen')} <ArrowRight size={16} />
        </Link>
      </section>
    );
  if (!letter) return <Loading />;
  if (order)
    return (
      <section className="checkout-done cb-card">
        <div className="dispatch-art">
          <Image src="/art/postbox.svg" alt="" unoptimized width={218} height={218} />
        </div>
        <div>
          <span className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#19714e]">
            <CheckCircle2 size={18} />
            {order.orderNumber}
          </span>
          <h1 className="font-display text-3xl">
            {t('Testbestelling geplaatst', 'Testbestellung aufgegeben')}
          </h1>
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-mute">
            {t(
              'Je brief staat klaar als proefdruk. Er is niets afgeschreven en je brief gaat niet op de post.',
              'Der Brief ist zum Testdruck bereit. Es wurde nichts abgebucht und dein Brief geht nicht in die Post.',
            )}
          </p>
          <div className="my-6 rounded-2xl bg-canvas p-4 text-sm">
            <b className="block wrap-anywhere">{order.recipientName}</b>
            <p className="mt-1 text-mute">
              {routeName(option, de)} · {postCarrier(order.recipientCountry)} · {total}
            </p>
          </div>
          <div className="button-row justify-center">
            <Link href="/bestellingen" className="cb-btn cb-btn-ghost">
              {t('Bestellingen', 'Bestellungen')}
            </Link>
            <Link className="cb-btn cb-btn-violet" href={`/bestellingen/${order.id}`}>
              {t('Bekijk details', 'Details anzeigen')}
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>
    );
  const hints = printWarnings(letter);
  const warnings = {
    sender: t(
      'Vul je afzenderadres in met straat en nummer, met op de volgende regel postcode en plaats.',
      'Ergänze den Absender: Straße und Hausnummer, dann PLZ und Ort in der nächsten Zeile.',
    ),
    recipient: t(
      'Controleer het ontvangstadres: straat en nummer, daaronder postcode en plaats.',
      'Prüfe die Empfängeranschrift: Straße und Nummer, darunter PLZ und Ort.',
    ),
    placeholder: t(
      'Je brief bevat nog tekst tussen blokhaken. Vul de ontbrekende gegevens in.',
      'Dein Brief enthält noch Platzhalter in eckigen Klammern.',
    ),
    length: t(
      'Kort lange adresregels in zodat het adres in het venster past.',
      'Kürze lange Adresszeilen, damit die Anschrift ins Fenster passt.',
    ),
  };
  const carrier = postCarrier(letter.recipientCountry);
  const ready =
    completeAddress(letter) &&
    !hints.includes('placeholder') &&
    checkout !== 'unavailable' &&
    (simulated || (accepted && !hints.length));
  return (
    <>
      <PageHead
        title={t('Verzenden per post', 'Per Post versenden')}
        sub={t('Controleer je brief en kies de verzendwijze.', 'Prüfe deinen Brief und wähle den Versand.')}
      >
        <Link href={`/brieven/${id}`} className="cb-btn cb-btn-ghost">
          <Pencil size={15} />
          {t('Brief bewerken', 'Brief bearbeiten')}
        </Link>
      </PageHead>
      <div className="dispatch-layout">
        <div className="dispatch-controls">
          <section className="cb-card shipping-card">
            <h2 className="section-label">
              <MapPin size={19} />
              {t('Adressen', 'Adressen')}
            </h2>
            <div className="address-path">
              {[
                {
                  label: t('Van', 'Von'),
                  name: letter.senderName,
                  address: letter.senderAddress,
                  country: letter.senderCountry,
                },
                {
                  label: t('Naar', 'An'),
                  name: letter.recipientName,
                  address: letter.recipientAddress,
                  country: letter.recipientCountry,
                },
              ].map((item) => (
                <div key={item.label}>
                  <div>
                    <Flag country={item.country || 'NL'} />
                    {item.label} ·{' '}
                    {item.country === 'DE' ? t('Duitsland', 'Deutschland') : t('Nederland', 'Niederlande')}
                  </div>
                  <b>{item.name || '—'}</b>
                  <p>{item.address || '—'}</p>
                </div>
              ))}
            </div>
            {(!completeAddress(letter) || !!hints.length) && (
              <div className="post-alert">
                <AlertCircle size={17} />
                <div>
                  {!completeAddress(letter)
                    ? t(
                        'Vul eerst de brieftekst, namen en adressen in.',
                        'Ergänze zuerst Text, Namen und Adressen.',
                      )
                    : hints.map((k) => <p key={k}>{warnings[k]}</p>)}
                  <Link className="mt-2 inline-flex font-bold underline" href={`/brieven/${id}`}>
                    {t('Gegevens aanpassen', 'Daten anpassen')}
                  </Link>
                </div>
              </div>
            )}
          </section>
          <section className="cb-card shipping-card">
            <h2 className="section-label">
              <Printer size={19} />
              {t('Verzendwijze', 'Versandart')}
            </h2>
            {(['standard', 'registered'] as const).map((value) => (
              <button
                key={value}
                type="button"
                className="post-method"
                aria-pressed={value === option}
                disabled={busy || !!redirect}
                onClick={() => {
                  if (value !== option) {
                    setOption(value);
                    attempt.current = '';
                  }
                }}
              >
                <span className="method-icon">
                  {value === 'registered' ? <MailCheck size={21} /> : <Mail size={21} />}
                </span>
                <span>
                  <b>{routeName(value, de)}</b>
                  <small>
                    {carrier}
                    {value === 'registered' ? ' · Track & trace' : ''}
                  </small>
                </span>
                <b>{euros(priceFor(letter?.recipientCountry, value, pages).cents, de)}</b>
                <span aria-hidden="true" className="method-radio">
                  {option === value && <Check size={12} strokeWidth={3} />}
                </span>
              </button>
            ))}
            <p className="shipping-includes">
              {t(
                'Inclusief printen op A4, envelop en porto. De eerste twee pagina’s zitten in de prijs, elke pagina daarna kost € 0,25 extra.',
                'Inklusive A4-Druck, Umschlag und Porto. Die ersten zwei Seiten sind inklusive, jede weitere Seite kostet 0,25 € zusätzlich.',
              )}
            </p>
            {price.extraPages > 0 && (
              <p className="shipping-includes" aria-live="polite">
                {t(
                  `Je brief telt ${price.pages} pagina’s: ${rate.included} inbegrepen + ${price.extraPages} × € 0,25.`,
                  `Dein Brief hat ${price.pages} Seiten: ${rate.included} inklusive + ${price.extraPages} × 0,25 €.`,
                )}
              </p>
            )}
            <div className="border-t pt-5">
              <h2 className="section-label">
                <CreditCard size={19} />
                {simulated
                  ? t('Betaalwijze (simulatie)', 'Zahlungsart (Simulation)')
                  : t('Betaling', 'Zahlung')}
              </h2>
              {simulated ? (
                <div className="pill-list">
                  {methods.map((m) => (
                    <button key={m} type="button" onClick={() => setMethod(m)} aria-pressed={m === method}>
                      {m === 'Card' ? t('Kaart', 'Karte') : m}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mb-5 text-sm leading-relaxed text-mute">
                  {t(
                    'Kies je betaalwijze op de beveiligde betaalpagina van Stripe.',
                    'Wähle die Zahlungsart auf der sicheren Zahlungsseite von Stripe.',
                  )}
                </p>
              )}
            </div>
            {/* Braini legt uit wat er na de betaling gebeurt; daarna de knop. */}
            <div className="braini-note">
              <Bot size={20} aria-hidden />
              <div>
                <b>
                  {t(
                    `Ik druk je brief zodra de betaling binnen is — daarna meld ik me weer.`,
                    `Ich drucke deinen Brief, sobald die Zahlung da ist — dann melde ich mich wieder.`,
                  )}
                </b>
                <ol>
                  <li>
                    {t(
                      `Je betaalt ${total}; de postzegel zit daarbij in.`,
                      `Du zahlst ${total}; das Porto ist enthalten.`,
                    )}
                  </li>
                  <li>
                    {t(
                      'Je betaalt bij Stripe. Je betaalgegevens gaan niet door onze servers.',
                      'Du zahlst bei Stripe. Deine Zahlungsdaten laufen nicht über unsere Server.',
                    )}
                  </li>
                  <li>
                    {t(
                      `Wij printen en enveloperen je brief; ${carrier} neemt hem mee.`,
                      `Wir drucken und kuvertieren deinen Brief; ${carrier} nimmt ihn mit.`,
                    )}
                  </li>
                </ol>
              </div>
            </div>
            <div className="shipping-total">
              <b>{t('Totaal', 'Gesamt')}</b>
              <strong>{total}</strong>
            </div>
            {checkout === 'unavailable' ? (
              <p className="form-error mb-3">
                {t(
                  'Betalingen zijn tijdelijk niet beschikbaar. Je brief blijft opgeslagen.',
                  'Zahlungen sind vorübergehend nicht möglich. Der Brief bleibt gespeichert.',
                )}
              </p>
            ) : (
              checkout !== 'live' && (
                <p className="notice mb-4">
                  {simulated
                    ? t(
                        'Testomgeving: geen echte betaling of verzending.',
                        'Testmodus: keine echte Zahlung oder Lieferung.',
                      )
                    : t(
                        'Stripe-test: gebruik alleen testgegevens. Je brief wordt niet verstuurd.',
                        'Stripe-Test: nur Testdaten verwenden. Kein Versand.',
                      )}
                </p>
              )
            )}
            {!simulated && checkout !== 'unavailable' && (
              <label className="shipping-terms">
                <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                <span>
                  {t(
                    'Ik heb de afdruk en adressen gecontroleerd en ga akkoord met de ',
                    'Ich habe den Ausdruck und beide Anschriften geprüft und akzeptiere die ',
                  )}
                  <Link
                    href="/juridisch#voorwaarden"
                    target="_blank"
                    className="font-bold text-brand underline"
                  >
                    {t('voorwaarden', 'Bedingungen')}
                  </Link>
                  {t(
                    ', inclusief de vervoersvoorwaarden van ',
                    ', einschließlich der Beförderungsbedingungen von ',
                  )}
                  <a
                    href="https://www.postnl.nl/algemene-voorwaarden/"
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-brand underline"
                  >
                    PostNL
                  </a>
                  {t(' en ', ' und ')}
                  <a
                    href="https://www.deutschepost.de/de/a/agb.html"
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-brand underline"
                  >
                    Deutsche Post
                  </a>
                  .
                  <small className="mt-2 block">
                    {t(
                      'Je brief wordt op maat gemaakt; na het bestellen geldt daarvoor geen herroepingsrecht. ',
                      'Dein Brief wird nach deinen Angaben gefertigt; nach der Bestellung gilt dafür kein Widerrufsrecht. ',
                    )}
                    <Link href="/juridisch#herroeping" target="_blank" className="font-bold text-brand underline">
                      {t('Lees hoe dat zit', 'Mehr dazu')}
                    </Link>
                    .
                  </small>
                </span>
              </label>
            )}
            {message && (
              <p className="form-error mb-4" role="alert">
                {message}
              </p>
            )}
            {redirect ? (
              <a
                href={redirect}
                target="_blank"
                rel="noreferrer"
                className="cb-btn cb-btn-violet min-h-12 w-full"
              >
                {t('Open Stripe', 'Stripe öffnen')} <ArrowUpRight size={16} />
              </a>
            ) : (
              <button
                className="cb-btn cb-btn-violet min-h-12 w-full"
                disabled={!ready || busy}
                onClick={submit}
              >
                {busy ? (
                  <LoaderCircle className="animate-spin" size={17} />
                ) : !simulated ? (
                  <LockKeyhole size={16} />
                ) : null}
                {simulated
                  ? t('Testbestelling plaatsen', 'Testbestellung aufgeben')
                  : checkout === 'test'
                    ? t('Testbetaling starten', 'Testzahlung starten')
                    : t(`Betaal ${total}`, `${total} bezahlen`)}
                <ArrowRight size={17} />
              </button>
            )}
            {existing && (
              <Link href={`/bestellingen/${existing}`} className="mini-link mt-3">
                {t('Bestelling bekijken', 'Bestellung öffnen')}
                <ArrowRight size={14} />
              </Link>
            )}
          </section>
        </div>
        <aside className="dispatch-preview">
          <div>
            {letter.signature ? <Signature size={18} /> : <FileText size={18} />}
            <span>{letter.title}</span>
            <button type="button" className="mini-link" onClick={() => setPreview(true)}>
              <Eye size={16} />
              {t('Vergroten', 'Vergrößern')}
            </button>
          </div>
          <A4Preview {...letter} />
          {letter.signature && (
            <p className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-brand-deep">
              <Signature size={16} />
              {t('Inclusief handtekening', 'Mit Unterschrift')}
            </p>
          )}
        </aside>
      </div>
      {preview && (
        <Modal title={t('Afdrukvoorbeeld', 'Druckvorschau')} wide onClose={() => setPreview(false)}>
          <A4Preview {...letter} />
        </Modal>
      )}
    </>
  );
}
export default function CheckoutPage() {
  return (
    <Suspense>
      <CheckoutParams />
    </Suspense>
  );
}
function CheckoutParams() {
  const params = useSearchParams();
  const id = params.get('letterId') || '';
  return (
    <Checkout key={id} id={id} initial={params.get('method') === 'registered' ? 'registered' : 'standard'} />
  );
}
