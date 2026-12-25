'use client';

import { useState } from 'react';
import { CheckCircle2, Star } from 'lucide-react';
import type { Order } from '@/lib/office';
import { useOffice } from './OfficeProvider';

/** A score is optional and belongs to the order, not to a public customer profile. */
export function ServiceRating({ order }: { order: Pick<Order, 'id'> & { serviceRating?: number | null } }) {
  const { t } = useOffice();
  const [saved, setSaved] = useState(order.serviceRating ?? null);
  const [value, setValue] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [done, setDone] = useState(false);
  async function submit(stars: number | null) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(`/api/orders/${order.id}/rating`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stars }),
      });
      if (!response.ok) throw new Error('rating');
      setSaved(stars);
      setValue(stars);
      setDone(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="cb-card mt-5 p-6" id="beoordeling">
      <h2 className="text-lg font-extrabold tracking-tight">
        {t('Hoe beviel het versturen met Office?', 'Wie zufrieden bist du mit dem Versand über Office?')}
      </h2>
      <p className="mt-1 text-sm text-mute">
        {t(
          'Je score telt mee in het openbare gemiddelde. Je naam en bestelgegevens blijven privé.',
          'Deine Bewertung zählt zum öffentlichen Durchschnitt. Name und Bestelldaten bleiben privat.',
        )}
      </p>
      <div className="button-row mt-3">
        <fieldset className="flex items-center" disabled={busy}>
          <legend className="sr-only">{t('Beoordeling', 'Bewertung')}</legend>
          {[1, 2, 3, 4, 5].map((stars) => (
            <label
              className="relative block cursor-pointer rounded-lg p-2 has-focus-visible:outline-2 has-focus-visible:outline-brand"
              key={stars}
            >
              <input
                className="sr-only"
                type="radio"
                name="rating"
                value={stars}
                aria-label={`${stars} ${stars === 1 ? t('ster', 'Stern') : t('sterren', 'Sterne')}`}
                checked={stars === value}
                onChange={() => {
                  setDone(false);
                  setValue(stars);
                }}
              />
              <Star
                size={25}
                className="text-brand"
                strokeWidth={1.6}
                fill={stars <= (value ?? 0) ? 'currentColor' : 'none'}
              />
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          className="cb-btn cb-btn-violet"
          disabled={busy || !value || value === saved}
          onClick={() => submit(value)}
        >
          {t('Beoordeling opslaan', 'Bewertung speichern')}
        </button>
        {saved && (
          <button type="button" className="mini-link" disabled={busy} onClick={() => submit(null)}>
            {t('Intrekken', 'Zurückziehen')}
          </button>
        )}
      </div>
      {done && (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm font-bold text-emerald-700">
          <CheckCircle2 size={16} />
          {saved
            ? t('Bedankt voor je beoordeling!', 'Danke für deine Bewertung!')
            : t('Beoordeling ingetrokken.', 'Bewertung zurückgezogen.')}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {t(
            'Opslaan is niet gelukt. Probeer het opnieuw.',
            'Speichern fehlgeschlagen. Bitte erneut versuchen.',
          )}
        </p>
      )}
    </section>
  );
}
