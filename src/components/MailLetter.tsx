'use client';

import { useState } from 'react';
import { Download, Send, CheckCircle2 } from 'lucide-react';
import { useOffice } from './OfficeProvider';
import { api, Modal, RequestError } from './UI';
import type { Draft } from '@/lib/drafts';
import { createPdf } from '@/lib/printing';

async function saveEmail(to: string, letter: Draft) {
  const pdf = await createPdf([letter]);
  const boundary = `office-${Date.now()}`;
  const subject = letter.subject || letter.title || 'CollaBrains Office';
  const encode = (text: string) =>
    btoa(Array.from(new TextEncoder().encode(text), (value) => String.fromCharCode(value)).join(''));
  const pdfContent = pdf
    .output('datauristring')
    .split(',')[1]
    .match(/.{1,76}/g)
    ?.join('\r\n');
  const message = [
    'X-Unsent: 1',
    `To: ${to}`,
    `Subject: =?UTF-8?B?${encode(subject)}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encode(
      letter.locale === 'de'
        ? 'Im Anhang finden Sie meinen Brief als PDF.'
        : 'Bijgevoegd vindt u mijn brief als pdf.',
    ),
    `--${boundary}`,
    'Content-Type: application/pdf; name="CollaBrains-Office.pdf"',
    'Content-Transfer-Encoding: base64',
    'Content-Disposition: attachment; filename="CollaBrains-Office.pdf"',
    '',
    pdfContent,
    `--${boundary}--`,
    '',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([message], { type: 'message/rfc822' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'CollaBrains-Office.eml';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export function MailLetter({
  id,
  letter,
  revision,
  email,
  onClose,
}: {
  id?: string;
  letter: Draft;
  revision?: string;
  email?: string | null;
  onClose: () => void;
}) {
  const { t, mail } = useOffice();
  const [to, setTo] = useState(email || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const live = !!id && mail;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (live) await api('send-email', 'POST', { to, letterId: id, revision });
      else await saveEmail(to, letter);
      setDone(true);
    } catch (err) {
      setError(
        err instanceof RequestError && err.status === 409
          ? t(
              'Deze brief is intussen gewijzigd. Controleer de nieuwste versie.',
              'Der Brief wurde geändert. Prüfe die aktuelle Version.',
            )
          : err instanceof RequestError && err.status === 422
            ? t(
                'Controleer het e-mailadres en vul alle velden in je brief in.',
                'Prüfe die E-Mail-Adresse und die Felder im Brief.',
              )
            : err instanceof RequestError && err.status === 429
              ? t('Limiet bereikt. Probeer het later opnieuw.', 'Limit erreicht. Bitte später versuchen.')
              : t(
                  'Dat is niet gelukt. Controleer het adres en probeer het opnieuw.',
                  'Fehler. Prüfe die Adresse und versuche es erneut.',
                ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        live ? t('E-mail versturen', 'E-Mail versenden') : t('E-mail voorbereiden', 'E-Mail vorbereiten')
      }
      onClose={onClose}
    >
      {done ? (
        <div role="status" className="space-y-4 text-sm">
          <CheckCircle2 size={26} className="text-ok" />
          <p>
            {live
              ? t(
                  'Je e-mail is door de mailserver geaccepteerd.',
                  'Die E-Mail wurde vom Mailserver angenommen.',
                )
              : t(
                  'Open het gedownloade .eml-bestand in je mailprogramma om de e-mail zelf te versturen.',
                  'Öffne die heruntergeladene .eml-Datei in deinem E-Mail-Programm und sende sie selbst ab.',
                )}
          </p>
          <button type="button" onClick={onClose} className="cb-btn cb-btn-ink">
            {t('Sluiten', 'Schließen')}
          </button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <p className="mb-5 text-sm leading-relaxed text-mute">
            {live
              ? t('Je brief wordt als pdf met de e-mail meegestuurd.', 'Dein Brief wird als PDF angehängt.')
              : t(
                  'Directe verzending is hier niet actief. Download een e-mailconcept met de pdf als bijlage. Open het in je mailprogramma en verstuur het zelf.',
                  'Der Direktversand ist nicht aktiv. Lade einen Entwurf mit PDF-Anhang herunter und versende ihn in deinem E-Mail-Programm.',
                )}
          </p>
          <label className="form-label">
            {t('E-mailadres ontvanger', 'E-Mail des Empfängers')}
            <input
              value={to}
              onChange={(e) => setTo(e.target.value)}
              type="email"
              required
              maxLength={254}
              placeholder={t('naam@voorbeeld.nl', 'name@beispiel.de')}
            />
          </label>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button className="cb-btn cb-btn-violet" disabled={busy}>
              {live ? (
                <>
                  <Send size={16} />
                  {t('Versturen', 'Versenden')}
                </>
              ) : (
                <>
                  <Download size={16} />
                  {t('Download concept', 'Entwurf herunterladen')}
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
