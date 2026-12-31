'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Check, FileDown, Mail, MailCheck } from 'lucide-react';
import { Flag } from './BrandHeader';
import { useOffice } from './OfficeProvider';
import { euros, priceCents, postCarrier, routeName, type Shipping } from '@/lib/post';
import './postage.css';

type Delivery = Shipping | 'pdf';

export function Postage({ partner = false }: { partner?: boolean }) {
  const { t, de, user, checkout } = useOffice();
  const [delivery, choose] = useState<Delivery>('standard');
  const [destination, setDestination] = useState('');
  const country = destination || (de ? 'NL' : 'DE');
  const options = [
    { value: 'standard', icon: Mail },
    { value: 'registered', icon: MailCheck },
    { value: 'pdf', icon: FileDown },
  ] as const;
  const name = (choice: Delivery) =>
    choice === 'pdf' ? t('Digitale pdf', 'Digitales PDF') : routeName(choice, de);
  const rate = (choice: Delivery) =>
    choice === 'pdf' ? t('Gratis', 'Kostenlos') : euros(priceCents[choice], de);
  const nation = (code: string) =>
    code === 'NL' ? t('Nederland', 'Niederlande') : t('Duitsland', 'Deutschland');
  const pdf = delivery === 'pdf';
  const url = `${user ? '/generator' : '/gratis'}?to=${country}&method=${delivery}`;
  return (
    <section className="night-section postage" id="tarieven" aria-labelledby="price-title">
      <div className="site-width postage-inner">
        <div className="postage-selector">
          <div className="overline">{t('Tarieven', 'Preise')}</div>
          <h2 id="price-title">
            {t('Je betaalt alleen', 'Du zahlst nur')} <em>{t('per brief.', 'pro Brief.')}</em>
          </h2>
          {/* De postlogo's horen hier: dit is de plek waar de klant ziet wie de
              brief werkelijk bezorgt, niet in de hero naast de betaalbadges. */}
          <p className="post-carriers">
            <span>{t('Verzonden via', 'Versand über')}</span>
            <Image src="/brand/postnl.svg" alt="PostNL" width={28} height={28} unoptimized />
            <Image
              className="post-carriers-dp"
              src="/brand/deutsche-post.svg"
              width={92}
              height={21}
              alt="Deutsche Post"
              unoptimized
            />
            {partner && (
              <span className="post-carriers-note">
                {t('In samenwerking met Deutsche Post', 'In Zusammenarbeit mit der Deutschen Post')}
              </span>
            )}
          </p>
          <div className="send-where">
            <span>{t('Bestemming', 'Zielland')}</span>
            <div className="send-to" role="group" aria-label={t('Bestemming', 'Zielland')}>
              {['NL', 'DE'].map((code) => (
                <button
                  type="button"
                  key={code}
                  onClick={() => setDestination(code)}
                  aria-pressed={code === country}
                >
                  <Flag country={code} />
                  {nation(code)}
                </button>
              ))}
            </div>
          </div>
          <div className="send-options" role="group" aria-label={t('Verzendwijze', 'Versandart')}>
            {options.map(({ value, icon: Icon }) => (
              <button
                type="button"
                key={value}
                onClick={() => choose(value)}
                aria-pressed={delivery === value}
              >
                <Icon size={21} />
                <span>{name(value)}</span>
                <b>{rate(value)}</b>
                <i>{delivery === value && <Check size={14} strokeWidth={3} />}</i>
              </button>
            ))}
          </div>
          <p className="postage-pages">
            {t(
              'De eerste twee pagina’s zitten in de prijs. Elke pagina daarna kost € 0,25 extra — het totaal zie je in de laatste stap.',
              'Die ersten zwei Seiten sind inklusive. Jede weitere Seite kostet 0,25 € zusätzlich — die Gesamtsumme siehst du im letzten Schritt.',
            )}
          </p>
        </div>
        <div className="quote-pocket">
          <div className="quote-paper">
            <div className="quote-brand">
              <Image src="/brand/office.svg" alt="" width={29} height={28} unoptimized />
              CollaBrains <span>Office</span>
            </div>
            <div className="office-stamp" aria-hidden="true">
              <span>{pdf ? 'PDF' : country}</span>
              <Image unoptimized src="/art/plane.svg" width={56} height={39} alt="" />
              <svg viewBox="0 0 96 46" fill="none" stroke="currentColor" strokeWidth="1.4">
                {[4, 12, 20, 28].map((offset) => (
                  <path key={offset} d={`M1 ${offset} q12 6 24 0t24 0t24 0t24 0`} />
                ))}
              </svg>
            </div>
            <div aria-live="polite" aria-atomic="true">
              <p className="quote-label">{name(delivery)}</p>
              <h3 key={`${country}${delivery}`}>
                {pdf ? t('Zelf versturen', 'Selbst versenden') : postCarrier(country)}
              </h3>
              <p className="quote-note">
                {pdf
                  ? t(
                      'Download je brief als pdf. Je kunt hem zelf printen of als bijlage versturen.',
                      'Als PDF herunterladen und selbst ausdrucken oder als Anhang versenden.',
                    )
                  : delivery === 'standard'
                    ? t(
                        'Inclusief printen op A4, envelop en porto. Zonder track & trace.',
                        'Inklusive A4-Druck, Umschlag und Porto. Ohne Sendungsverfolgung.',
                      )
                    : t(
                        'Inclusief printen op A4, envelop, porto en een code om je brief te volgen.',
                        'Inklusive A4-Druck, Umschlag, Porto und einer Nummer zur Sendungsverfolgung.',
                      )}
              </p>
              <div className="quote-tear" aria-hidden="true" />
              <div className="quote-result">
                <span>{t('Totaal per brief', 'Gesamt pro Brief')}</span>
                <b>{rate(delivery)}</b>
              </div>
            </div>
            <Link href={url} className="sky-button sky-primary">
              {t('Brief maken', 'Brief erstellen')} <ArrowRight size={18} />
            </Link>
          </div>
        </div>
      </div>
      <p className="postage-preview site-width">
        {t(
          'Ook per maand: Office Premium — de volledige scanner met tien pagina’s, tekstherkenning op onze server en je persoonlijke archief, plus je eigen klant-inbox.',
          'Auch monatlich: Office Premium — der vollständige Scanner mit zehn Seiten, Texterkennung auf unserem Server und deinem persönlichen Archiv, plus dein eigenes Postfach.',
        )}{' '}
        <Link href="/prijzen" className="premium-inline">
          {t('Bekijk Premium', 'Premium ansehen')} <ArrowRight size={14} />
        </Link>
      </p>
      {checkout !== 'live' && (
        <p className="postage-preview site-width">
          {checkout === 'unavailable'
            ? t(
                'Je kunt je brief alvast maken en downloaden. Betalen is tijdelijk niet beschikbaar.',
                'Erstellen und Download sind möglich. Zahlungen sind vorübergehend nicht verfügbar.',
              )
            : t(
                'Je kunt het bestelproces hier testen. Er wordt niets afgeschreven of fysiek verzonden.',
                'Du kannst die Bestellung hier testen. Es wird nichts abgebucht oder per Post verschickt.',
              )}
        </p>
      )}
    </section>
  );
}
