'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Crown, LoaderCircle } from 'lucide-react';
import { BrandHeader, BrandFooter } from '@/components/BrandHeader';
import { useOffice } from '@/components/OfficeProvider';
// Bewust lokaal getypeerd: dit bestand draait in de browser en mag de
// server-only module (`src/lib/premium.ts`) niet importeren.
type Price = { amount: number; currency: string; interval: string | null };

type Status = {
  premium: boolean;
  price: Price | null;
  canManage?: boolean;
};

function priceLabel(price: Price, de: boolean) {
  const amount = new Intl.NumberFormat(de ? 'de-DE' : 'nl-NL', {
    style: 'currency',
    currency: price.currency || 'EUR',
  }).format(price.amount / 100);
  const unit = price.interval === 'year' ? (de ? 'pro Jahr' : 'per jaar') : de ? 'pro Monat' : 'per maand';
  return `${amount} ${unit}`;
}

/**
 * De abonnementspagina. Eén product: Office Premium. Wat het is, wat het kost
 * (uit Stripe, niet verzonnen) en de knop die de betaalstroom start.
 */
export default function PricingPage() {
  const { t, user, de, premium } = useOffice();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetch('/api/premium', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: Status) => {
        if (alive) setStatus(data);
      })
      .catch(() => {
        if (alive) setStatus({ premium, price: null });
      });
    return () => {
      alive = false;
    };
  }, [premium]);

  async function go(action: 'checkout' | 'portal') {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/premium/${action}`, { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (res.ok && data.url) {
        window.location.assign(data.url);
        return;
      }
      setError(
        res.status === 503
          ? t('Premium is nog niet ingesteld. Mail ons en we regelen het.', 'Premium ist noch nicht eingerichtet. Schreib uns, wir kümmern uns darum.')
          : data.error || t('Dat lukte niet. Probeer het opnieuw.', 'Das hat nicht geklappt. Versuche es erneut.'),
      );
    } catch {
      setError(t('Geen verbinding. Probeer het opnieuw.', 'Keine Verbindung. Versuche es erneut.'));
    }
    setBusy(false);
  }

  const active = status?.premium ?? premium;
  const price = status?.price ?? null;
  const features = [
    t('Tekstherkenning op onze eigen server — sneller, en beter Nederlands en Duits', 'Texterkennung auf unserem eigenen Server — schneller und besser für Deutsch und Niederländisch'),
    t('Scans bewaren in je persoonlijke archief — alleen als jij dat kiest', 'Scans in deinem persönlichen Archiv speichern — nur wenn du es willst'),
    t('Onbeperkt pdf’s ondertekenen, zonder voetregel onderaan', 'Unbegrenzt PDFs unterschreiben, ohne Fußzeile'),
    t('Je persoonlijke klant-inbox voor inkomende post', 'Dein persönliches Postfach für eingehende Post'),
    t('Maandelijks opzegbaar, zonder opzegtermijn', 'Monatlich kündbar, ohne Kündigungsfrist'),
  ];

  return (
    <div className="light-site">
      <BrandHeader />
      <main className="mx-auto max-w-4xl px-5 py-12 md:py-20">
        <div className="text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f1ebff] text-[#6d40db]">
            <Crown size={24} />
          </span>
          <h1 className="font-display mt-5 text-4xl md:text-5xl">{t('Office Premium', 'Office Premium')}</h1>
          <p className="mx-auto mt-4 max-w-2xl text-[17px] leading-relaxed text-mute">
            {t(
              'Eén abonnement voor de volledige documentscanner en je persoonlijke klant-inbox.',
              'Ein Abonnement für den vollständigen Dokumentenscanner und dein persönliches Postfach.',
            )}
          </p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-[1.3fr_1fr]">
          <section className="cb-card p-6 md:p-8" aria-labelledby="premium-included">
            <h2 id="premium-included" className="font-display text-2xl text-ink">
              {t('Inbegrepen', 'Inklusive')}
            </h2>
            <ul className="mt-5 space-y-3 text-[15px] leading-relaxed">
              {features.map((feature) => (
                <li key={feature} className="flex gap-3">
                  <Check size={18} className="mt-0.5 flex-none text-[#2f9e6f]" aria-hidden />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <div className="mt-7 border-t pt-6">
              <p className="text-[15px] leading-relaxed text-mute">
                {t(
                  'Wat je zonder abonnement houdt: de volledige scanner — tien pagina’s, draaien, bijsnijden, combineren en tekst herkennen in je browser — drie handtekeningen op een pdf, de Briefstudio, de sjablonen en de losse briefbestelling. Premium gaat over wat wij op onze server doen, niet over wat je browser al kan.',
                  'Was du ohne Abonnement behältst: den vollständigen Scanner — zehn Seiten, drehen, zuschneiden, zusammenfügen und Text im Browser erkennen — drei Unterschriften auf einer PDF, das Briefstudio, die Vorlagen und die einzelne Briefbestellung. Premium betrifft, was wir auf unserem Server tun, nicht das, was dein Browser schon kann.',
                )}
              </p>
            </div>
          </section>

          <aside className="cb-card flex flex-col p-6 md:p-8" aria-labelledby="premium-price">
            <h2 id="premium-price" className="font-display text-xl text-ink">
              {t('Prijs', 'Preis')}
            </h2>
            <p className="font-display mt-3 text-3xl text-ink">
              {active
                ? t('Actief', 'Aktiv')
                : price
                  ? priceLabel(price, de)
                  : t('Abonnement', 'Abonnement')}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-mute">
              {active
                ? t(
                    'Je abonnement is actief. Opzeggen of je betaalmethode wijzigen kan op de beheerpagina.',
                    'Dein Abonnement ist aktiv. Kündigen oder Zahlungsmethode ändern kannst du auf der Verwaltungsseite.',
                  )
                : t(
                    'De prijs en de voorwaarden zie je vóór je betaalt. Opzeggen kan altijd via de beheerpagina.',
                    'Preis und Bedingungen siehst du vor der Zahlung. Kündigen kannst du jederzeit über die Verwaltungsseite.',
                  )}
            </p>
            {error && (
              <p role="alert" className="mt-4 rounded-xl bg-[#fff0f4] p-3 text-sm text-[#913142]">
                {error}
              </p>
            )}
            <div className="mt-auto pt-6">
              {active ? (
                <button
                  type="button"
                  className="cb-btn cb-btn-soft w-full"
                  disabled={busy}
                  onClick={() => void go('portal')}
                >
                  {busy ? <LoaderCircle size={18} className="animate-spin" /> : null}
                  {t('Beheer abonnement', 'Abonnement verwalten')}
                </button>
              ) : user ? (
                <button
                  type="button"
                  className="cb-btn cb-btn-violet w-full"
                  disabled={busy}
                  onClick={() => void go('checkout')}
                >
                  {busy ? <LoaderCircle size={18} className="animate-spin" /> : <Crown size={18} />}
                  {t('Word Premium', 'Premium werden')}
                </button>
              ) : (
                <Link className="cb-btn cb-btn-violet w-full" href="/login?next=/profiel">
                  {t('Inloggen om te abonneren', 'Anmelden zum Abonnieren')}
                  <ArrowRight size={17} />
                </Link>
              )}
              {!active && (
                <p className="mt-3 text-center text-xs text-mute">
                  {t('Betaling via Stripe. Opzeggen kan maandelijks.', 'Zahlung über Stripe. Monatlich kündbar.')}
                </p>
              )}
            </div>
          </aside>
        </div>

        <p className="mt-10 text-center text-sm text-mute">
          {t('Vragen over het abonnement? Mail ', 'Fragen zum Abonnement? Schreib an ')}
          <a className="text-brand underline underline-offset-2" href="mailto:info@collabrains.nl">
            info@collabrains.nl
          </a>
          .{' '}
          {t('Zakelijke voorwaarden staan in ', 'Geschäftsbedingungen stehen in ')}
          <Link className="text-brand underline underline-offset-2" href="/juridisch">
            {t('de juridische informatie', 'den rechtlichen Hinweisen')}
          </Link>
          .
        </p>
      </main>
      <BrandFooter />
    </div>
  );
}
