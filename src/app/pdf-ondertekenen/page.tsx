'use client';

import Link from 'next/link';
import { ArrowUpRight, Check, Crown, LockKeyhole } from 'lucide-react';
import { BrandFooter, BrandHeader } from '@/components/BrandHeader';
import { useOffice } from '@/components/OfficeProvider';
import { PdfSigner } from '@/components/sign/PdfSigner';
import { FREE_SIGNATURES } from '@/lib/sign';

/**
 * De vindbare tool: "pdf ondertekenen". De tekst staat er voor de zoekmachine en
 * voor de twijfelaar, de tool staat meteen bovenaan — wie hier komt heeft een
 * handtekening nodig, geen folder.
 */
export default function SignPdfPage() {
  const { t, de } = useOffice();

  const steps = [
    t('Sleep je pdf naar de pagina', 'Zieh de PDF auf die Seite'),
    t('Teken je handtekening en klik waar hij moet staan', 'Zeichne die Unterschrift und klicke, wohin sie gehört'),
    t('Download de pdf — met de tekst nog steeds scherp', 'Lade die PDF herunter — der Text bleibt scharf'),
  ];
  const faq = [
    [
      t('Is een zo ondertekende pdf rechtsgeldig?', 'Ist eine so unterschriebene PDF rechtsgültig?'),
      t(
        'Voor de meeste overeenkomsten en formulieren wel: dit is een gewone elektronische handtekening, en die is in Nederland en Duitsland in beginsel geldig. Voor een paar zaken is een gekwalificeerde elektronische handtekening verplicht (bijvoorbeeld sommige notariële akten en bepaalde huur- en arbeidscontracten). Daarvoor zijn wij de juiste partij niet — dan heb je een aanbieder met een erkend certificaat nodig. Wij zeggen dat liever vooraf dan dat je er later achter komt.',
        'Für die meisten Verträge und Formulare ja: das ist eine einfache elektronische Signatur, und die ist in Deutschland und den Niederlanden grundsätzlich gültig. Für einige Fälle ist eine qualifizierte elektronische Signatur vorgeschrieben (etwa bestimmte notarielle Urkunden und manche Miet- und Arbeitsverträge). Dafür sind wir die falsche Adresse — dann brauchst du einen Anbieter mit anerkanntem Zertifikat. Das sagen wir lieber vorher.',
      ),
    ],
    [
      t('Blijft de tekst in mijn pdf scherp?', 'Bleibt der Text in meiner PDF scharf?'),
      t(
        'Ja. We schrijven je handtekening als losse laag in het originele bestand, in plaats van de pagina als plaatje plat te drukken. De tekst blijft dus selecteerbaar, doorzoekbaar en scherp — ook als je later in- en uitzoomt.',
        'Ja. Wir schreiben die Unterschrift als eigene Ebene in die Originaldatei, statt die Seite als Bild plattzudrücken. Der Text bleibt also auswählbar, durchsuchbar und scharf — auch beim späteren Zoomen.',
      ),
    ],
    [
      t('Waar blijft mijn pdf?', 'Wo bleibt meine PDF?'),
      t(
        'In je browser. Het bestand wordt hier gelezen, hier ondertekend en hier gedownload; het gaat niet naar onze server. Alleen de teller van je gratis handtekeningen komt langs de server, en daar staat geen document in.',
        'In deinem Browser. Die Datei wird hier gelesen, hier unterschrieben und hier heruntergeladen; sie geht nicht an unseren Server. Nur der Zähler deiner kostenlosen Unterschriften läuft über den Server, und darin steht kein Dokument.',
      ),
    ],
    [
      t('Hoeveel kost het?', 'Was kostet es?'),
      t(
        `De eerste ${FREE_SIGNATURES} handtekeningen zijn gratis, zonder account. Daarna koop je een tegoed of neem je Office Premium: onbeperkt ondertekenen, zonder voetregel onderaan de pdf.`,
        `Die ersten ${FREE_SIGNATURES} Unterschriften sind kostenlos, ohne Konto. Danach kaufst du ein Guthaben oder nimmst Office Premium: unbegrenzt unterzeichnen, ohne Fußzeile unter der PDF.`,
      ),
    ],
    [
      t('Kan ik ook een paraaf of datum zetten?', 'Kann ich auch ein Kürzel oder Datum setzen?'),
      t(
        'Ja: je kunt meerdere handtekeningen op één document zetten, op verschillende pagina’s, en ze apart verschuiven en groter of kleiner maken. Zo zet je bijvoorbeeld een paraaf bij elke pagina en je handtekening onderaan de laatste.',
        'Ja: du kannst mehrere Unterschriften in einem Dokument setzen, auf verschiedenen Seiten, und sie einzeln verschieben und skalieren. So setzt du etwa ein Handzeichen auf jede Seite und die Unterschrift unter die letzte.',
      ),
    ],
  ];

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: de ? 'PDF unterschreiben' : 'PDF ondertekenen',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        inLanguage: ['nl', 'de'],
        description: de
          ? 'PDF kostenlos online unterschreiben: Unterschrift zeichnen, auf die Seite setzen, herunterladen. Ohne Konto.'
          : 'Pdf gratis online ondertekenen: handtekening tekenen, op de pagina zetten, downloaden. Zonder account.',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
        publisher: { '@type': 'Organization', name: 'CollaBrains Office' },
      },
      {
        '@type': 'HowTo',
        name: de ? 'PDF unterschreiben' : 'PDF ondertekenen',
        step: steps.map((text, index) => ({
          '@type': 'HowToStep',
          position: index + 1,
          text,
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: faq.map(([question, answer]) => ({
          '@type': 'Question',
          name: question,
          acceptedAnswer: { '@type': 'Answer', text: answer },
        })),
      },
    ],
  };

  return (
    <div className="light-site">
      <BrandHeader active="/pdf-ondertekenen" />
      <main className="mx-auto max-w-5xl px-5 py-10 md:py-14">
        <header className="text-center">
          <h1 className="font-display text-4xl md:text-5xl">
            {de ? 'PDF unterschreiben' : 'PDF ondertekenen'}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-[17px] leading-relaxed text-mute">
            {de
              ? 'Setze deine Unterschrift auf eine PDF und lade sie direkt herunter. Kostenlos, ohne Konto — und deine Datei bleibt in deinem Browser.'
              : 'Zet je handtekening op een pdf en download hem direct. Gratis, zonder account — en je bestand blijft in je eigen browser.'}
          </p>
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#f1ebff] px-4 py-1.5 text-sm text-[#4b3670]">
            <LockKeyhole size={14} />
            {de
              ? 'Kein Upload: die PDF verlässt dein Gerät nicht'
              : 'Geen upload: de pdf verlaat je apparaat niet'}
          </p>
        </header>

        <div className="mt-8">
          <PdfSigner />
        </div>

        <section className="mt-14 grid gap-4 md:grid-cols-3" aria-labelledby="hoe">
          <h2 id="hoe" className="font-display text-2xl md:col-span-3">
            {de ? 'So funktioniert es' : 'Zo werkt het'}
          </h2>
          {steps.map((step, index) => (
            <div key={step} className="cb-card p-5">
              <span className="font-display text-2xl text-[#6d40db]">{index + 1}</span>
              <p className="mt-2 text-[15px] leading-relaxed">{step}</p>
            </div>
          ))}
        </section>

        <section className="mt-12 grid gap-5 md:grid-cols-[1.2fr_1fr]" aria-labelledby="prijs">
          <div className="cb-card p-6">
            <h2 id="prijs" className="font-display text-2xl">
              {de ? 'Was es kostet' : 'Wat het kost'}
            </h2>
            <ul className="mt-4 space-y-3 text-[15px] leading-relaxed">
              {[
                de
                  ? `${FREE_SIGNATURES} Unterschriften gratis, ohne Konto`
                  : `${FREE_SIGNATURES} handtekeningen gratis, zonder account`,
                de
                  ? 'Danach weitere 3 gratis mit Konto, oder ein Guthaben bzw. Premium'
                  : 'Daarna nog 3 gratis met een account, of een tegoed of Premium',
                de
                  ? 'Premium: unbegrenzt unterzeichnen, ohne Fußzeile'
                  : 'Premium: onbeperkt ondertekenen, zonder voetregel',
              ].map((line) => (
                <li key={line} className="flex gap-3">
                  <Check size={18} className="mt-0.5 flex-none text-[#2f9e6f]" aria-hidden />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <Link className="mini-link mt-5" href="/prijzen">
              <Crown size={15} />
              {de ? 'Preise ansehen' : 'Bekijk de prijzen'} <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="cb-card p-6">
            <h2 className="font-display text-2xl">{de ? 'Auch praktisch' : 'Ook handig'}</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-mute">
              {de
                ? 'Dokumente scannen und unterschreiben, oder einen Brief mit Unterschrift schreiben und versenden.'
                : 'Documenten scannen en ondertekenen, of een brief met handtekening schrijven en versturen.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link className="cb-btn cb-btn-soft" href="/scanner">
                {de ? 'Dokumente scannen' : 'Documenten scannen'}
              </Link>
              <Link className="cb-btn cb-btn-soft" href="/gratis">
                {de ? 'Brief schreiben' : 'Brief schrijven'}
              </Link>
            </div>
          </div>
        </section>

        <section className="mt-12" aria-labelledby="faq">
          <h2 id="faq" className="font-display text-2xl">
            {de ? 'Häufige Fragen' : 'Veelgestelde vragen'}
          </h2>
          <div className="mt-4 grid gap-3">
            {faq.map(([question, answer]) => (
              <details key={question} className="cb-card p-5">
                <summary className="cursor-pointer font-bold">{question}</summary>
                <p className="mt-3 text-[15px] leading-relaxed text-mute">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      </main>
      <BrandFooter />
    </div>
  );
}
