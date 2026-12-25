'use client';

import { useRef, useState, type RefObject } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  Play,
  Check,
  ScanLine,
  Sparkles,
  MailCheck,
  X,
  ChevronDown,
  Landmark,
  FileText,
} from 'lucide-react';
import Link from 'next/link';
import { useOffice } from './OfficeProvider';
import { Flag } from './BrandHeader';

function useSteps() {
  const { t } = useOffice();
  return [
    {
      icon: ScanLine,
      title: t('Scan je brief', 'Brief scannen'),
      text: t(
        'Maak een foto of upload een pdf. In dit voorbeeld vraagt het Finanzamt in Berlijn om een reactie.',
        'Fotografiere deinen Brief oder lade eine PDF hoch. Hier erwartet das Finanzamt Berlin eine Antwort.',
      ),
    },
    {
      icon: Sparkles,
      title: t('Laat AI een antwoord opstellen', 'KI-Antwort erstellen'),
      text: t(
        'Kies Nederlands of Duits. Lees het voorstel na, vul ontbrekende gegevens in en zet je handtekening.',
        'Wähle Deutsch oder Niederländisch. Prüfe den Entwurf, ergänze fehlende Angaben und unterschreibe.',
      ),
    },
    {
      icon: MailCheck,
      title: t('Kies hoe je verstuurt', 'Versandart wählen'),
      text: t(
        'Download je brief als pdf of kies voor verzending per post. In je account volg je de voortgang van je bestelling.',
        'Lade deinen Brief als PDF herunter oder wähle den Postversand. In deinem Konto siehst du den aktuellen Bestellstatus.',
      ),
    },
  ];
}
function StepArt({ step }: { step: number }) {
  const steps = useSteps();
  const { t } = useOffice();
  const Icon = steps[step].icon;
  return (
    <div className={`step-art art-${step}`} aria-hidden="true" key={step}>
      <div className="step-mock">
        <div className="sample-bar">
          <Icon size={18} />
          <span>
            {
              [
                t('Brief scannen', 'Brief scannen'),
                t('Antwoord in het Duits', 'Antwort auf Deutsch'),
                t('Verzendoverzicht', 'Versandübersicht'),
              ][step]
            }
          </span>
          <Flag country="de" />
        </div>
        {step === 0 && (
          <div className="scan-area">
            <div className="sample-page">
              <div>
                <Landmark size={22} />
                Finanzamt Berlin
              </div>
              <b>Anforderung von Unterlagen</b>
              <i />
              <i />
              <i />
              <p>Bitte senden Sie uns die fehlenden Unterlagen bis zum 17. Mai.</p>
              <i />
            </div>
            <span className="scanner-bar" />
          </div>
        )}
        {step === 1 && (
          <div className="sample-reply">
            <p>
              {t(
                'Vraag twee weken uitstel om de documenten aan te leveren.',
                'Bitte um zwei Wochen mehr Zeit für die Unterlagen.',
              )}
            </p>
            <div>
              <Sparkles size={16} />
              Sehr geehrte Damen und Herren,
              <br />
              <br />
              hiermit bitte ich Sie um eine Fristverlängerung von zwei Wochen für die Einreichung der
              angeforderten Unterlagen.
              <br />
              <br />
              Mit freundlichen Grüßen
              <br />
              Robin de Vries
            </div>
          </div>
        )}
        {step === 2 && (
          <div className="sample-delivery">
            <div>
              <FileText />
              Finanzamt Berlin<span>Deutsche Post</span>
            </div>
            {[
              t('Brief goedgekeurd', 'Brief freigegeben'),
              t('Geprint en ingepakt', 'Gedruckt und verpackt'),
              t('Overgedragen aan Deutsche Post', 'An die Deutsche Post übergeben'),
            ].map((label, i) => (
              <p key={label}>
                <span style={{ animationDelay: `${i * 0.35}s` }}>
                  <Check size={15} />
                </span>
                {label}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
export function Workflow() {
  const tour = useRef<HTMLDialogElement>(null);
  const { t } = useOffice();
  const steps = useSteps();
  const [step, setStep] = useState(0);
  return (
    <section id="zo-werkt-het" className="night-section work-section">
      <div className="site-width workflow">
        <div className="product-display">
          <StepArt step={step} />
        </div>
        <div>
          <div className="overline">{t('Zo werkt het', 'So funktioniert’s')}</div>
          <h2>
            {t('Van upload tot', 'Vom Upload zum')} <em>{t('brievenbus.', 'Briefkasten.')}</em>
          </h2>
          <div className="workflow-steps">
            {steps.map(({ title, text }, i) => (
              <div className={step === i ? 'current-step' : ''} key={i}>
                <button onClick={() => setStep(i)} aria-expanded={step === i}>
                  <span>0{i + 1}</span>
                  {title}
                  <ChevronDown size={19} />
                </button>
                {step === i && <p>{text}</p>}
              </div>
            ))}
          </div>
          <button type="button" className="workflow-demo sky-button sky-secondary" onClick={() => tour.current?.showModal()} aria-haspopup="dialog"><Play size={15} fill="currentColor" />{t('Bekijk demo', 'Demo ansehen')}</button>
          <DemoDialog dialog={tour} />
        </div>
      </div>
    </section>
  );
}

export function DemoDialog({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) {
  const { t, user } = useOffice();
  const steps = useSteps();
  const [step, setStep] = useState(0);
  const close = () => dialog.current?.close();
  return (
    <dialog
      ref={dialog}
      className="tour-window"
      aria-labelledby="tour-heading"
      onClose={() => setStep(0)}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div className="tour-content">
        <div className="tour-toolbar">
          <span>Office demo</span>
          <div>{step + 1} / 3</div>
          <button onClick={close} aria-label={t('Sluiten', 'Schließen')}>
            <X size={19} />
          </button>
        </div>
        <StepArt step={step} />
        <div className="tour-summary" aria-live="polite">
          <h2 id="tour-heading">{steps[step].title}</h2>
          <p>{steps[step].text}</p>
        </div>
        <div className="tour-controls">
          {step > 0 ? (
            <button className="sky-button sky-secondary" onClick={() => setStep((s) => s - 1)}>
              <ArrowLeft size={17} />
              {t('Terug', 'Zurück')}
            </button>
          ) : (
            <div />
          )}
          {step < 2 ? (
            <button className="sky-button sky-primary" onClick={() => setStep((s) => s + 1)}>
              {t('Volgende', 'Weiter')}
              <ArrowRight size={17} />
            </button>
          ) : (
            <Link className="sky-button sky-primary" href={user ? '/generator' : '/gratis?start=write'} onClick={close}>
              {t('Zelf proberen', 'Selbst testen')}
              <ArrowRight size={17} />
            </Link>
          )}
        </div>
        {!user && step < 2 && (
          <Link className="open-trial" href="/gratis?start=write" onClick={close}>
            {t('Open de gratis briefstudio', 'Kostenloses Briefstudio öffnen')}
            <ArrowUpRight size={15} />
          </Link>
        )}
      </div>
    </dialog>
  );
}
