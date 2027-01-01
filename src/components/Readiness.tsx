'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CircleDashed,
  CircleAlert,
  CreditCard,
  Globe2,
  KeyRound,
  Mail,
  Network,
  PlugZap,
  RefreshCw,
  Server,
  Sparkles,
  Webhook,
  type LucideIcon,
} from 'lucide-react';
import { api, Loading, PageHead, RequestError } from './UI';
import { useOffice } from './OfficeProvider';
import type { Mode } from '@/lib/post';
import type { providerFlags } from '@/lib/configuration';

type Outcome = 'ok' | 'failed' | 'missing';
type Settings = ReturnType<typeof providerFlags> & {
  mode: Mode;
  pendingEmails: number;
  tests?: Record<string, Outcome>;
};
type Row = {
  name: string;
  icon: LucideIcon;
  enabled: boolean;
  info: string;
  config: string;
  test?: Outcome;
  link?: string;
};
export function Readiness() {
  const { t } = useOffice();
  const [info, setInfo] = useState<Settings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const read = useCallback(
    (test = false) =>
      api<Settings>('admin/readiness', test ? 'POST' : 'GET')
        .then((data) => {
          setInfo(data);
          setError(false);
        })
        .catch((err) => {
          if (err instanceof RequestError && err.status === 403) window.location.reload();
          setError(true);
        })
        .finally(() => setBusy(false)),
    [],
  );
  useEffect(() => {
    void read();
  }, [read]);
  if (!info) return <Loading retry={() => read()} failed={error} />;
  const rows: Row[] = [
    {
      name: 'Stripe Checkout',
      icon: CreditCard,
      enabled: info.stripeKey && (info.matches || info.requested === 'preview'),
      test: info.tests?.stripe,
      info: t(
        'Gebruik een sleutel die bij de gekozen betaalmodus past. De controle leest de modus van het account, niet de omzet.',
        'Verwende den Schlüssel für den gewählten Zahlungsmodus. Die Prüfung zeigt nur den Modus des Kontos.',
      ),
      config: 'STRIPE_SECRET_KEY',
      link: 'https://dashboard.stripe.com/apikeys',
    },
    {
      name: 'Stripe webhook',
      icon: Webhook,
      enabled: info.webhook,
      info: t(
        'Koppel de vier Checkout-gebeurtenissen aan het onderstaande adres. De ondertekening wordt bij elke melding gecontroleerd.',
        'Verknüpfe die vier Checkout-Ereignisse mit der URL unten. Die Signatur wird bei jedem Eingang geprüft.',
      ),
      config: 'STRIPE_WEBHOOK_SECRET',
      link: 'https://dashboard.stripe.com/webhooks',
    },
    {
      name: t('Publiek webadres', 'Öffentliche Adresse'),
      icon: Globe2,
      enabled: !!info.url,
      info: t(
        'Vast HTTPS-adres voor de terugkeer van Stripe en links in bevestigingsmails.',
        'Feste HTTPS-Adresse für die Rückleitung von Stripe und E-Mail-Links.',
      ),
      config: 'APP_URL',
    },
    {
      name: t('Briefassistent', 'Briefassistent'),
      icon: Sparkles,
      enabled: info.ai,
      test: info.tests?.ai,
      info: t(
        `Provider: ${info.aiProvider === 'off' ? 'uit' : info.aiProvider}${info.aiModel ? ` · ${info.aiModel}` : ''}. De controle vraagt alleen het ingestelde model op. Gast- en demoaccounts blijven in de voorbeeldmodus.`,
        `Anbieter: ${info.aiProvider === 'off' ? 'aus' : info.aiProvider}${info.aiModel ? ` · ${info.aiModel}` : ''}. Es wird nur die Modellverfügbarkeit abgefragt. Gäste und Demokonten nutzen weiterhin Vorlagen.`,
      ),
      config: 'AI_PROVIDER · AI_API_KEY · AI_MODEL (of OPENAI_*)',
      link: 'https://platform.openai.com/api-keys',
    },
    {
      name: 'Authelia (core)',
      icon: KeyRound,
      enabled: info.shared.authelia,
      info: t(
        'Lichtgewicht centrale toegangscontrole (SSO/forward-auth) voor interne diensten: webmail, printruimte, Paperless. Office-login blijft passkey.',
        'Leichtgewichtige zentrale Zugangskontrolle (SSO/Forward-Auth) für interne Dienste: Webmail, Druckraum, Paperless. Office-Login bleibt Passkey.',
      ),
      config: 'AUTHELIA_URL',
    },
    {
      name: 'Stalwart (core)',
      icon: Mail,
      enabled: info.shared.stalwart,
      info: t(
        'Mailserver voor klant-inboxen (max 6 tekens, per betalende klant) en de printruimte-inbox; Admin-API wordt vanuit Office aangeroepen.',
        'Mailserver für Kunden-Postfächer (max. 6 Zeichen, pro zahlender Kunde) und das Druckraum-Postfach; Admin-API wird von Office aufgerufen.',
      ),
      config: 'STALWART_URL · STALWART_ADMIN_TOKEN',
    },
    {
      name: 'Paperless (project)',
      icon: Archive,
      enabled: info.shared.paperless,
      info: t(
        'Alleen-lezen archiefkoppeling. Het token blijft op de server en verlaat hem nooit.',
        'Schreibgeschützter Archivzugriff. Das Token bleibt auf dem Server.',
      ),
      config: 'PAPERLESS_URL · PAPERLESS_TOKEN',
    },
    {
      name: 'NetBird (project)',
      icon: Network,
      enabled: info.shared.netbird,
      info: t(
        'Privé mesh-netwerk voor server→server verkeer binnen het Dokploy-project.',
        'Privates Mesh-Netzwerk für Server-zu-Server-Verkehr im Dokploy-Projekt.',
      ),
      config: 'NETBIRD_API_URL · NETBIRD_API_TOKEN',
    },
    {
      name: t('Uitgaande e-mail', 'E-Mail-Versand'),
      icon: Mail,
      enabled: info.mail,
      test: info.tests?.mail,
      info: t(
        'Controleert de SMTP-verbinding en aanmelding. Er wordt geen e-mail verstuurd.',
        'Prüft SMTP-Verbindung und Anmeldung ohne eine Nachricht zu senden.',
      ),
      config: 'SMTP_HOST · SMTP_PORT · SMTP_USER · SMTP_PASS · MAIL_FROM · MAIL_SENDER_NAME · MAIL_REPLY_TO',
    },
    {
      name: t('Automatisch opnieuw proberen', 'Automatische Wiederholung'),
      icon: Server,
      enabled: info.scheduler,
      info: t(
        'Plan elke vijf minuten een beveiligd POST-verzoek voor nog niet verzonden bevestigingen.',
        'Plane alle fünf Minuten einen geschützten POST-Aufruf für ausstehende E-Mails.',
      ),
      config: 'CRON_SECRET · /api/cron/order-emails',
    },
  ];
  const mode = {
    preview: t('Lokale testmodus', 'Lokaler Testmodus'),
    test: t('Stripe testmodus', 'Stripe-Testmodus'),
    live: t('Live betalingen', 'Live-Zahlungen'),
    unavailable: t('Afrekenen geblokkeerd', 'Zahlung gesperrt'),
  }[info.mode];
  return (
    <section>
      <PageHead
        title={t('Koppelingen', 'Verbindungen')}
        sub={t(
          'Alleen voor beheerders. Sleutels blijven op de server.',
          'Nur für Administratoren. Schlüssel bleiben auf dem Server.',
        )}
      >
        <button
          className="cb-btn cb-btn-violet"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void read(true);
          }}
        >
          <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />
          {busy ? t('Controleren…', 'Prüfung läuft…') : t('Test verbindingen', 'Verbindungen prüfen')}
        </button>
      </PageHead>
      <div className="cb-panel-deep mb-5 flex flex-wrap items-center justify-between gap-5 p-6 sm:p-8">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-[#d2c0ff]">
            <PlugZap size={18} /> Office · {t('Betaalmodus', 'Zahlungsmodus')}
          </div>
          <h2 className="font-display text-2xl">{mode}</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#d6d2e5]">
            {info.mode === 'live'
              ? t(
                  'Controleer vóór de eerste bestelling de webhook en de bezetting van de printkamer.',
                  'Prüfe vor der ersten Bestellung den Webhook und den Druckraum.',
                )
              : info.mode === 'unavailable'
                ? t(
                    'De gekozen betaalmodus mist een geldige sleutel, webhook of URL. Betalen is uitgeschakeld.',
                    'Schlüssel, Webhook oder URL fehlen oder passen nicht. Zahlungen sind gesperrt.',
                  )
                : t(
                    'Geen echte afschrijvingen of verzendingen. Activeer live pas na een volledige test.',
                    'Keine echten Buchungen oder Sendungen. Erst nach einem vollständigen Test live schalten.',
                  )}
          </p>
        </div>
        <div className="rounded-2xl border border-white/20 bg-white/5 px-6 py-4">
          <b className="block text-3xl">{info.pendingEmails}</b>
          <span className="text-sm text-[#ddd9ea]">{t('E-mails in wachtrij', 'Ausstehende E-Mails')}</span>
        </div>
      </div>
      <div role="status" className="mb-4 text-sm text-mute">
        {error
          ? t(
              'Controle niet mogelijk. Probeer het later opnieuw.',
              'Prüfung fehlgeschlagen. Versuche es später erneut.',
            )
          : info.tests
            ? t(
                'Controle afgerond. Alleen ingestelde diensten zijn gecontroleerd.',
                'Prüfung abgeschlossen. Nur konfigurierte Dienste wurden geprüft.',
              )
            : t(
                'Ingesteld betekent dat de configuratie aanwezig is. Test de verbinding apart.',
                'Konfiguriert bedeutet, dass die Einstellungen vorhanden sind. Prüfe die Verbindung separat.',
              )}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {rows.map(({ name, icon: Icon, enabled, info: description, test, config, link }) => (
          <section className="cb-card flex min-w-0 flex-col p-5 sm:p-6" key={config}>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <span className="soft-icon">
                <Icon size={19} />
              </span>
              <h3 className="font-bold">{name}</h3>
              <span
                className={`cb-chip ml-auto ${test === 'failed' ? 'bg-red-50 text-red-800' : test === 'ok' ? 'cb-chip-ok' : enabled ? 'cb-chip-violet' : ''}`}
              >
                {test === 'failed' ? (
                  <>
                    <CircleAlert size={14} />
                    {t('Controle mislukt', 'Fehler')}
                  </>
                ) : test === 'ok' ? (
                  <>
                    <CheckCircle2 size={14} />
                    {t('Bereikbaar', 'Erreichbar')}
                  </>
                ) : enabled ? (
                  <>
                    <Check size={14} />
                    {t('Ingesteld', 'Konfiguriert')}
                  </>
                ) : (
                  <>
                    <CircleDashed size={14} />
                    {t('Niet ingesteld', 'Nicht eingerichtet')}
                  </>
                )}
              </span>
            </div>
            <p className="mb-5 grow text-sm leading-relaxed text-mute">{description}</p>
            <div className="flex items-center justify-between gap-3">
              <code className="text-xs leading-relaxed wrap-anywhere text-[#564879]">{config}</code>
              {link && (
                <a className="icon-ctrl" aria-label={name} href={link} target="_blank" rel="noreferrer">
                  <ArrowUpRight size={16} />
                </a>
              )}
            </div>
          </section>
        ))}
      </div>
      <details className="cb-card mt-4 p-6 text-sm leading-relaxed">
        <summary className="font-bold">{t('Stappen voor livegang', 'Schritte zum Livebetrieb')}</summary>
        <ol className="mt-5 list-decimal space-y-3 pl-5 text-mute">
          <li>
            {t(
              'Stel de waarden in op de server. Test eerst met',
              'Setze die Werte auf dem Server. Teste zuerst mit',
            )}{' '}
            <code>OFFICE_CHECKOUT=test</code>.
          </li>
          <li>
            Stripe webhook: <code className="wrap-anywhere">{info.url || 'APP_URL'}/api/stripe/webhook</code>
            <div className="mt-1 break-all font-mono text-xs">
              checkout.session.completed · checkout.session.async_payment_succeeded ·
              checkout.session.async_payment_failed · checkout.session.expired
            </div>
          </li>
          <li>
            {t(
              'Controleer een betaling, een afgebroken betaling en een proefdruk met een eigen account. Het gedeelde demoaccount gebruikt nooit Stripe.',
              'Teste eine Zahlung, einen Abbruch und einen Probedruck mit einem eigenen Konto. Das Demokonto nutzt nie Stripe.',
            )}
          </li>
          <li>
            {t(
              'Vernieuw het beheerderswachtwoord. Gebruik live sleutels en zet',
              'Wechsle das Adminpasswort. Verwende Live-Schlüssel und setze',
            )}{' '}
            <code>OFFICE_CHECKOUT=live</code>.{' '}
            {t(
              'Start Office opnieuw. Printen en afgeven blijven handmatige stappen.',
              'Office neu starten. Druck und Übergabe erfolgen manuell.',
            )}
          </li>
        </ol>
      </details>
    </section>
  );
}
