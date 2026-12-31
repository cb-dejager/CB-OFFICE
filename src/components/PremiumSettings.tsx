'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowUpRight, Check, Crown, LoaderCircle } from 'lucide-react';
import { useOffice } from './OfficeProvider';

type Price = { amount: number; currency: string; interval: string | null };
type PremiumView = {
  premium: boolean;
  state?: 'active' | 'pending' | 'suspended' | 'none';
  price: Price | null;
  checkoutReady?: boolean;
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
 * Abonnement op /profiel. Eén product: Office Premium (volledige scanner +
 * persoonlijke inbox). Toont de status, start de betaalstroom en — belangrijker —
 * geeft toegang tot opzeggen via de Stripe-beheerpagina.
 */
export function PremiumSettings() {
  const { t, de, premium, user } = useOffice();
  const query = useSearchParams();
  const [view, setView] = useState<PremiumView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetch('/api/premium', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: PremiumView) => {
        if (alive) setView(data);
      })
      .catch(() => {
        if (alive) setView({ premium, price: null });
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
      const data = (await res.json().catch(() => ({}))) as { url?: string };
      if (res.ok && data.url) {
        window.location.assign(data.url);
        return;
      }
      setError(t('Dat lukte niet. Probeer het opnieuw.', 'Das hat nicht geklappt. Versuche es erneut.'));
    } catch {
      setError(t('Geen verbinding. Probeer het opnieuw.', 'Keine Verbindung. Versuche es erneut.'));
    }
    setBusy(false);
  }

  const active = view?.premium ?? premium;
  const justPaid = query.get('abonnement') === 'actief';

  return (
    <section className="cb-card flex flex-col gap-3 p-6">
      <h2 className="section-label">
        <Crown size={19} />
        {t('Abonnement', 'Abonnement')}
      </h2>
      {justPaid && active && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-[#eefaf3] p-3 text-sm text-[#1f6b4a]">
          <Check size={16} />
          {t('Betaling gelukt — je Premium is actief.', 'Zahlung erfolgreich — dein Premium ist aktiv.')}
        </p>
      )}
      <p className="max-w-2xl text-sm leading-relaxed text-mute">
        {active
          ? t(
              'Office Premium is actief: de scanner doet tot tien pagina’s, herkent tekst op onze eigen server en bewaart scans in je archief als je dat kiest. Je persoonlijke inbox hoort erbij.',
              'Office Premium ist aktiv: der Scanner schafft bis zu zehn Seiten, erkennt Text auf unserem eigenen Server und speichert Scans in deinem Archiv, wenn du es willst. Dein persönliches Postfach ist inklusive.',
            )
          : t(
              'Zonder abonnement gebruik je de scanner als demo: één pagina, tekst in je browser. Met Office Premium scan je tot tien pagina’s, herkennen wij de tekst op onze eigen server en bewaar je scans in je persoonlijke archief.',
              'Ohne Abonnement nutzt du den Scanner als Demo: eine Seite, Text im Browser. Mit Office Premium scannst du bis zu zehn Seiten, erkennen wir den Text auf unserem eigenen Server und speicherst du Scans in deinem persönlichen Archiv.',
            )}
      </p>
      {view?.price && !active && (
        <b className="text-lg">{priceLabel(view.price, de)}</b>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-[#fff0f4] p-3 text-sm text-[#913142]">
          {error}
        </p>
      )}
      <div className="button-row mt-auto">
        {active ? (
          <>
            <button
              type="button"
              className="cb-btn cb-btn-ghost"
              disabled={busy}
              onClick={() => void go('portal')}
            >
              {busy ? <LoaderCircle size={15} className="animate-spin" /> : null}
              {t('Beheer abonnement', 'Abonnement verwalten')}
            </button>
            <Link href="/scanner" className="mini-link">
              {t('Naar de scanner', 'Zum Scanner')} <ArrowUpRight size={16} />
            </Link>
          </>
        ) : (
          <>
            <button
              type="button"
              className="cb-btn cb-btn-violet"
              disabled={busy}
              onClick={() => void go('checkout')}
            >
              {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Crown size={15} />}
              {t('Word Premium', 'Premium werden')}
            </button>
            <Link href="/prijzen" className="mini-link">
              {t('Wat zit erin?', 'Was ist enthalten?')} <ArrowUpRight size={16} />
            </Link>
          </>
        )}
      </div>
      {!user?.demo && !active && !view?.checkoutReady && view !== null && (
        <p className="text-xs text-mute">
          {t(
            'Abonneren kan zodra de betaalstroom is ingesteld; tot die tijd kun je ons mailen.',
            'Abonnieren ist möglich, sobald die Zahlung eingerichtet ist; bis dahin kannst du uns schreiben.',
          )}
        </p>
      )}
    </section>
  );
}
