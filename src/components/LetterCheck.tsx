'use client';

import { ArrowRight, BookUser, Check, CircleAlert, FilePenLine, ListChecks, PenTool } from 'lucide-react';
import { printWarnings } from '@/lib/post';
import { openFields } from '@/lib/document-fields';
import type { Draft } from '@/lib/drafts';
import { useOffice } from './OfficeProvider';
import { Modal } from './UI';

export type FixTarget = 'text' | 'fields' | 'address' | 'signature';
export function readiness(doc: Draft) {
  const issues = printWarnings(doc);
  const text = !!doc.body.trim();
  const fields = openFields(doc).length;
  const addresses =
    !issues.some((w) => w === 'recipient' || w === 'sender' || w === 'length') &&
    ![doc.senderName, doc.senderAddress, doc.recipientName, doc.recipientAddress].some((s) =>
      /\[[^\]]+\]/.test(s),
    );
  const score = Number(text) + Number(text && fields === 0) + Number(addresses);
  return { issues, text, fields, addresses, score };
}
export function LetterCheck({
  doc,
  go,
  close,
}: {
  doc: Draft;
  go: (field: FixTarget) => void;
  close: () => void;
}) {
  const { t } = useOffice();
  const { text, fields, addresses, score, issues } = readiness(doc);
  const checks = [
    {
      title: t('Brieftekst', 'Brieftext'),
      ok: text,
      jump: 'text',
      icon: FilePenLine,
      description: text
        ? t(
            'Je brief bevat tekst. Lees hem nog even na.',
            'Der Brief enthält Text. Lies ihn noch einmal durch.',
          )
        : t('Voeg je tekst toe of maak een concept.', 'Schreibe einen Text oder erstelle einen Entwurf.'),
    },
    {
      title: t('Invulvelden', 'Platzhalter'),
      ok: text && fields === 0,
      jump: 'fields',
      icon: ListChecks,
      description: fields
        ? t(`${fields} open. Vul ze in met de invulhulp.`, `${fields} offen. Nutze die Ausfüllhilfe.`)
        : text
          ? t('Geen open velden in onderwerp of tekst.', 'Keine offenen Felder im Betreff oder Text.')
          : t('Schrijf eerst je brief.', 'Schreibe zuerst deinen Brief.'),
    },
    {
      title: t('Postadressen', 'Postanschriften'),
      ok: addresses,
      jump: 'address',
      icon: BookUser,
      description: addresses
        ? t('Beide adressen hebben het juiste formaat.', 'Beide Anschriften haben das richtige Format.')
        : issues.includes('length')
          ? t('Kort de adresregels in voor het envelopvenster.', 'Kürze die Zeilen für das Adressfenster.')
          : t(
              'Vul per adres de naam, straat en huisnummer in. Zet postcode en plaats op een nieuwe regel.',
              'Gib Name, Straße und Hausnummer ein. PLZ und Ort gehören in eine neue Zeile.',
            ),
    },
    {
      title: t('Handtekening', 'Unterschrift'),
      ok: !!doc.signature,
      jump: 'signature',
      icon: PenTool,
      description: doc.signature
        ? t('Handtekening geplaatst.', 'Unterschrift eingefügt.')
        : t(
            'Optioneel. Controleer of de ontvanger een origineel verlangt.',
            'Optional. Prüfe, ob der Empfänger ein Original verlangt.',
          ),
    },
  ] as const;
  return (
    <Modal title={t('Briefcheck', 'Briefprüfung')} onClose={close}>
      <div className="check-intro">
        <span>
          <b>{score}</b>/3
        </span>
        <p>
          {score === 3
            ? t(
                'Klaar voor de laatste controle. Bekijk je brief op A4.',
                'Bereit zur letzten Prüfung. Prüfe die A4-Vorschau.',
              )
            : t(
                'Controleer deze punten vóór verzending per post.',
                'Prüfe diese Punkte vor dem Postversand.',
              )}
        </p>
      </div>
      <div className="preflight-list">
        {checks.map(({ icon: Icon, title, ok, jump, description }) => (
          <button type="button" key={title} onClick={() => go(jump)}>
            <span className="soft-icon">
              <Icon size={19} />
            </span>
            <span>
              <b>{title}</b>
              <small>{description}</small>
            </span>
            {ok ? (
              <Check className="good" size={18} />
            ) : jump === 'signature' ? (
              <ArrowRight size={17} />
            ) : (
              <CircleAlert className="attention" size={17} />
            )}
          </button>
        ))}
      </div>
      <p className="check-hint">
        {t(
          'Office controleert het formaat, niet of een adres bestaat of je brief juridisch geldig is.',
          'Office prüft das Format, nicht die Existenz der Anschrift oder die rechtliche Gültigkeit.',
        )}
      </p>
      <div className="modal-actions">
        <button
          type="button"
          className="cb-btn cb-btn-violet"
          onClick={() => (score === 3 ? close() : go(!text ? 'text' : fields ? 'fields' : 'address'))}
        >
          {score === 3 ? t('Gereed', 'Fertig') : t('Gegevens aanvullen', 'Angaben ergänzen')}
          <ArrowRight size={16} />
        </button>
      </div>
    </Modal>
  );
}
