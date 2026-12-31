'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  KeyRound,
  LayoutTemplate,
  Plus,
  Scale,
  ScanLine,
  Send,
  ShieldCheck,
  Star,
  Tag,
} from 'lucide-react';
import { BrandFooter, BrandHeader } from './BrandHeader';
import { AskBraini } from './Braini';
import { StartLetter } from './StartLetter';
import { GlobeStage } from './GlobeStage';
import { Postage } from './Postage';
import { AppGrid } from './Apps';
import { useOffice } from './OfficeProvider';
import { Workflow } from './Tour';
import { priceCents } from '@/lib/post';
import type { ShippingProof } from '@/lib/shipping-proof';

type IntroProps = { proof: ShippingProof; partner: boolean };

function Intro({ proof, partner }: IntroProps) {
  const { t, de } = useOffice();
  const locale = de ? 'de-DE' : 'nl-NL';
  const price = (priceCents.standard / 100).toLocaleString(locale, { minimumFractionDigits: 2 });
  const sent = proof.sent.toLocaleString(locale);
  return (
    <>
      <div className="hero-sky" aria-hidden="true" />
      <section className="site-width first-scene" aria-labelledby="headline">
        <div className="hero-stage">
          <div className="hero-copy">
            <div className="trust-bar" role="group" aria-label={t('Waarom klanten voor ons kiezen', 'Warum Kunden uns wählen')}>
              <span className="trust-carriers">
                <span className="trust-label">{t('Verzending via', 'Versand mit')}</span>
                <Image src="/brand/postnl.svg" alt="PostNL" width={34} height={34} unoptimized />
                <Image
                  className="trust-dp"
                  src="/brand/deutsche-post.svg"
                  width={104}
                  height={23}
                  alt="Deutsche Post"
                  unoptimized
                />
                {partner && (
                  <span className="trust-partner">
                    {t('In samenwerking met Deutsche Post', 'In Zusammenarbeit mit der Deutschen Post')}
                  </span>
                )}
              </span>
              <span className="trust-divider" aria-hidden="true" />
              <span className="trust-item">
                <ShieldCheck size={15} aria-hidden="true" />
                {t('Veilig betalen met Stripe', 'Sicher zahlen mit Stripe')}
              </span>
              <span className="trust-item">
                <Scale size={15} aria-hidden="true" />
                {t('AVG-conform', 'DSGVO-konform')}
              </span>
              <span className="trust-item">
                <KeyRound size={15} aria-hidden="true" />
                {t('Passkey-login', 'Passkey-Login')}
              </span>
              {proof.reviews && (
                <span className="trust-item trust-rating">
                  <Star size={15} fill="currentColor" aria-hidden="true" />
                  <b>
                    {proof.reviews.average.toLocaleString(locale, { minimumFractionDigits: 1 })}/5
                  </b>
                  {proof.reviews.total.toLocaleString(locale)} {t('beoordelingen', 'Bewertungen')}
                </span>
              )}
            </div>
            <h1 id="headline" lang={de ? 'de' : 'nl'}>
              {t('Brieven sturen,', 'Briefe senden,')}
              <br />
              <span>
                {t('zonder grenzen.', 'ohne Grenzen.')}
                <svg aria-hidden="true" className="ink-underline" viewBox="0 0 278 22" fill="none">
                  <defs>
                    <linearGradient id="ink-light">
                      <stop stopColor="#c3a1ff" />
                      <stop offset="1" stopColor="#8553ff" />
                    </linearGradient>
                  </defs>
                  <path
                    pathLength="1"
                    d="M5 16Q108 -2 272 9Q218 12 181 20"
                    stroke="url(#ink-light)"
                    strokeWidth="3.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </h1>
            <p>
              {t(
                'Schrijf je brief met AI of kies een sjabloon. Onderteken online en laat ons je brief printen en versturen.',
                'Schreibe mit KI oder nutze eine Vorlage. Unterschreibe online, wir drucken und versenden deinen Brief.',
              )}
            </p>
            <div className="hero-actions">
              <StartLetter />
              <Link className="sky-button sky-secondary" href="/scanner">
                <ScanLine size={20} />
                {t('Brief scannen', 'Brief scannen')}
              </Link>
            </div>
            <div className="assurances">
              {proof.sent > 0 ? (
                <span>
                  <Send size={15} />
                  {proof.sent === 1
                    ? t('1 brief verstuurd', '1 Brief verschickt')
                    : t(`Al ${sent} brieven verstuurd`, `Schon ${sent} Briefe verschickt`)}
                </span>
              ) : (
                <span>
                  <Check size={16} />
                  {t('Geen abonnement', 'Kein Abo')}
                </span>
              )}
              <a className="assurance-link" href="#tarieven">
                <Check size={16} />
                {t(`Vanaf € ${price} per brief`, `Ab ${price} € pro Brief`)}
              </a>
            </div>
          </div>
          <GlobeStage />
        </div>
        <AppGrid />
        <a
          className="explore-cue"
          href="#zo-werkt-het"
          aria-label={t('Ontdek hoe het werkt', 'So funktioniert es')}
        >
          <ArrowDown strokeWidth={1.7} size={20} />
        </a>
      </section>
    </>
  );
}

function Questions() {
  const { t } = useOffice();
  const [expanded, setExpanded] = useState<number | null>(null);
  const faq = [
    [
      t('Hoe scan ik meerdere pagina’s?', 'Wie scanne ich mehrere Seiten?'),
      t(
        'Open de documentscanner en maak per pagina een foto. Of selecteer meerdere foto’s en pdf’s tegelijk. Zonder abonnement scan je één pagina naar pdf; met Office Premium combineer je tot tien pagina’s, draaien en bijsnijden inbegrepen, herkennen wij de tekst op onze eigen server en bewaar je scans in je persoonlijke archief. Daarna download je één pdf of ga je met de tekst naar de Briefstudio.',
        'Öffne den Dokumentenscanner und fotografiere die Seiten einzeln. Oder wähle mehrere Bilder und PDFs auf einmal. Ohne Abonnement scannst du eine Seite als PDF; mit Office Premium kombinierst du bis zu zehn Seiten, drehen und zuschneiden inklusive, erkennen wir den Text auf unserem eigenen Server und speicherst du Scans in deinem persönlichen Archiv. Danach lädst du eine PDF herunter oder gehst mit dem Text ins Briefstudio.',
      ),
    ],
    [
      t('Waar kan Braini mij bij helpen?', 'Wie kann Braini mir helfen?'),
      t(
        'Braini wijst je de weg bij scannen, schrijven en verzenden. De hulpchat gebruikt vaste antwoorden en leest je documenten niet. In de Briefstudio kun je zelf een AI-concept laten maken als de functie actief is. Zonder account kun je oefenen met een voorbeeld.',
        'Braini hilft beim Scannen, Schreiben und Versenden. Der Hilfechat nutzt vorformulierte Antworten und liest keine Dokumente. Im Briefstudio kannst du einen KI-Entwurf erstellen, wenn die Funktion aktiv ist. Ohne Konto kannst du ein Beispiel ausprobieren.',
      ),
    ],
    [
      t('Hoe onderteken ik een brief?', 'Wie unterschreibe ich einen Brief?'),
      t(
        'Kies Ondertekenen in de Briefstudio. Teken met een muis, vinger of pen, of typ je naam. Je handtekening verschijnt in de pdf en op de afdruk. Dit is geen gekwalificeerde elektronische handtekening. Controleer of de ontvanger een origineel vereist.',
        'Wähle in der Briefstudio-Leiste „Unterschreiben“. Zeichne mit Maus, Finger oder Stift oder tippe deinen Namen. Die Unterschrift erscheint in der PDF und auf dem Ausdruck. Sie ist keine qualifizierte elektronische Signatur. Prüfe, ob ein Original verlangt wird.',
      ),
    ],
    [
      t('Wordt mijn concept automatisch bewaard?', 'Wird mein Entwurf automatisch gespeichert?'),
      t(
        'In je persoonlijke werkruimte wel. Na het bewerken kun je tot tien eerdere versies terugzetten. Handtekeningen worden niet meegenomen in die geschiedenis. In de gratis tool blijft je tekst in dit tabblad totdat je zelf kiest voor opslaan.',
        'Im persönlichen Konto ja. Bis zu zehn frühere Versionen lassen sich ohne Unterschriften wiederherstellen. Im Gratis-Tool bleibt dein Text im Tab, bis du selbst speicherst.',
      ),
    ],
    [
      t(
        'Kan ik een Duitse brief in het Nederlands beantwoorden?',
        'Kann ich einen niederländischen Brief auf Deutsch beantworten?',
      ),
      t(
        'Ja. De taal van de website en de taal van je antwoord kies je apart. Je kunt ook een Nederlandstalige instructie geven voor een Duitse brief.',
        'Ja. Du kannst die Sprache der Website und die deines Briefes unabhängig voneinander einstellen. Auch mit deutschen Anweisungen kannst du eine niederländische Antwort erstellen.',
      ),
    ],
    [
      t('Kan ik mijn brief nog aanpassen?', 'Kann ich meinen Brief noch ändern?'),
      t(
        'Ja. In de A4-weergave zie je je tekst, de afzender en de ontvanger. Bewerk het concept voordat je het bestelt. Een al geplaatste bestelling verandert niet mee.',
        'Ja. In der A4-Vorschau siehst du Text, Absender und Empfänger. Änderungen am Entwurf wirken sich nicht auf bestehende Bestellungen aus.',
      ),
    ],
    [
      t('Hoe werkt de verzending?', 'Wie wird der Brief verschickt?'),
      t(
        'Na bevestiging van de betaling gaat je bestelling naar de printkamer. Daar wordt je brief geprint en aan PostNL of Deutsche Post overgedragen. Met een verzendcode kun je aangetekende post volgen. Testorders worden niet verzonden.',
        'Nach bestätigter Zahlung wird dein Brief in unserem Druckraum gedruckt und an die Deutsche Post oder PostNL übergeben. Einschreiben kannst du mit einer Sendungsnummer verfolgen. Testbestellungen werden nicht verschickt.',
      ),
    ],
    [
      t('Wat kan ik zonder account doen?', 'Was kann ich ohne Konto tun?'),
      t(
        'Met de gratis tool kun je een voorbeeldbrief maken, een formulier invullen en je document als pdf downloaden. Voor het bewaren van documenten, adressen en afspraken heb je een account nodig.',
        'Mit dem Gratis-Tool kannst du einen Beispielbrief erstellen, ein Formular ausfüllen und dein Dokument als PDF herunterladen. Zum Speichern von Briefen, Adressen und Terminen brauchst du ein Konto.',
      ),
    ],
    [
      t('Hoe beheer ik mijn gegevens?', 'Wie verwalte ich meine Daten?'),
      t(
        'Onder Mijn gegevens kun je je eigen gegevens downloaden of je account verwijderen.',
        'Unter „Meine Daten“ kannst du deine Daten herunterladen oder dein Konto löschen.',
      ),
    ],
  ];
  return (
    <section className="night-section" id="faq">
      <div className="site-width faq-layout">
        <div>
          <div className="overline">FAQ</div>
          <h2>
            {t('Veelgestelde', 'Häufige')}
            <br />
            <em>{t('vragen.', 'Fragen.')}</em>
          </h2>
          <a className="help-link" href="https://support.collabrains.nl" target="_blank" rel="noreferrer">
            CollaBrains Support <ArrowUpRight size={17} />
          </a>
        </div>
        <div className="question-list">
          {faq.map(([q, a], i) => (
            <div key={i} className={`question ${expanded === i ? 'unfolded' : ''}`}>
              <h3>
                <button
                  aria-expanded={expanded === i}
                  aria-controls={`a-${i}`}
                  onClick={() => setExpanded(expanded === i ? null : i)}
                >
                  {q}
                  <Plus size={21} />
                </button>
              </h3>
              <div id={`a-${i}`} aria-hidden={expanded !== i}>
                <p>{a}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function StatsStrip({
  proof,
  templateCount,
}: {
  proof: ShippingProof;
  templateCount: number;
}) {
  const { t, de } = useOffice();
  const locale = de ? 'de-DE' : 'nl-NL';
  const price = (priceCents.standard / 100).toLocaleString(locale, { minimumFractionDigits: 2 });
  const cells: { icon: typeof Send; value: string; label: string }[] = [];
  if (proof.sent > 0) {
    cells.push({
      icon: Send,
      value: proof.sent.toLocaleString(locale),
      label: t('Brieven al verstuurd', 'Briefe schon versendet'),
    });
  }
  if (proof.reviews) {
    cells.push({
      icon: Star,
      value: `${proof.reviews.average.toLocaleString(locale, { minimumFractionDigits: 1 })}/5`,
      label: `${proof.reviews.total.toLocaleString(locale)} ${t('beoordelingen', 'Bewertungen')}`,
    });
  }
  cells.push({
    icon: LayoutTemplate,
    value: String(templateCount),
    label: t('Kant-en-klare sjablonen', 'Fertige Vorlagen'),
  });
  cells.push({
    icon: ScanLine,
    value: '10',
    label: t('Pagina’s per scan met Premium', 'Seiten pro Scan mit Premium'),
  });
  if (cells.length < 3) {
    cells.push({
      icon: Tag,
      value: `€ ${price}`,
      label: t('Prijs per brief', 'Preis pro Brief'),
    });
  }
  return (
    <section
      className="stats-strip"
      aria-label={t('CollaBrains Office in cijfers', 'CollaBrains Office in Zahlen')}
    >
      <div className="site-width">
        <span className="stats-eyebrow">
          {t('CollaBrains Office in cijfers', 'CollaBrains Office in Zahlen')}
        </span>
        <div className="stats-cells">
          {cells.map((cell) => {
            const Icon = cell.icon;
            return (
              <div key={cell.value + cell.label} className="stat">
                <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
                <span className="stat-text">
                  <b>{cell.value}</b>
                  <span>{cell.label}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function Landing({ proof, partner, templateCount }: IntroProps & { templateCount: number }) {
  const { t, user } = useOffice();
  return (
    <div className="home-page">
      <BrandHeader home />
      <main>
        <Intro proof={proof} partner={partner} />
        <StatsStrip proof={proof} templateCount={templateCount} />
        <Workflow />
        <Postage />
        <Questions />
        <section className="finale">
          <div className="site-width">
            <div>
              <h2>{t('Klaar voor je eerste brief?', 'Bereit für deinen ersten Brief?')}</h2>
              <div className="hero-actions">
                <Link href={user ? '/generator' : '/gratis?start=write'} className="sky-button sky-primary">
                  {user ? t('Nieuwe brief', 'Neuer Brief') : t('Start gratis', 'Gratis starten')}{' '}
                  <ArrowRight size={18} />
                </Link>
                <AskBraini />
              </div>
            </div>
            <Image src="/art/office-letter.svg" width={440} height={440} alt="" unoptimized />
          </div>
        </section>
      </main>
      <BrandFooter />
    </div>
  );
}
