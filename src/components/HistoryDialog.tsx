'use client';

import { useEffect, useState } from 'react';
import { History, RotateCcw, Trash2 } from 'lucide-react';
import { normalizeDraft, type Draft } from '@/lib/drafts';
import { useOffice } from './OfficeProvider';
import { api, Loading, Modal } from './UI';
import { A4Preview } from './A4Preview';

type Version = { id: string; document: Draft; savedAt: string };
export function HistoryDialog({
  id,
  restore,
  close,
}: {
  id: string;
  restore: (patch: Draft) => Promise<void>;
  close: () => void;
}) {
  const { t, de } = useOffice();
  const [history, setHistory] = useState<Version[]>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(0);
  const [clear, setClear] = useState(false);
  const [error, setError] = useState(false);
  const endpoint = `letters/${id}/versions`;
  useEffect(() => {
    let active = true;
    api<{ versions: Version[] }>(endpoint)
      .then((data) => {
        if (active) setHistory(data.versions);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [endpoint]);
  const version = history?.[selected];
  const timestamp = (s: string) =>
    new Intl.DateTimeFormat(de ? 'de-DE' : 'nl-NL', {
      timeZone: 'Europe/Amsterdam',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(s));
  async function handle() {
    if (!version || busy) return;
    setBusy(true);
    setError(false);
    try {
      if (clear) {
        await api(endpoint, 'DELETE');
        setHistory([]);
        setClear(false);
      } else await restore({ ...normalizeDraft(version.document), signature: '' });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={t('Versiegeschiedenis', 'Versionsverlauf')}
      onClose={() => {
        if (!busy) close();
      }}
      wide={!!version}
    >
      {failed || !history ? (
        <Loading failed={failed} />
      ) : !version ? (
        <div className="revision-empty">
          <History size={28} />
          <b>{t('Geen eerdere versies', 'Keine älteren Versionen')}</b>
          <p>
            {t(
              'Na het aanpassen van deze brief vind je hier de laatste tien eerdere versies.',
              'Nach einer Änderung findest du hier die letzten zehn früheren Versionen.',
            )}
          </p>
        </div>
      ) : (
        <>
          {clear ? (
            <p className="text-sm leading-relaxed text-mute">
              {t(
                'Alle eerdere versies definitief verwijderen? Je huidige document en je bestellingen blijven behouden.',
                'Alle früheren Versionen endgültig löschen? Das aktuelle Dokument und die Bestellungen bleiben erhalten.',
              )}
            </p>
          ) : (
            <div className="revision-grid">
              <div>
                <span className="cb-chip cb-chip-violet">
                  <History size={14} />
                  {t('Eerder opgeslagen', 'Früher gespeichert')}
                </span>
                <label className="form-label mt-4">
                  {t('Kies een versie', 'Version wählen')}
                  <select value={selected} onChange={(e) => setSelected(Number(e.target.value))}>
                    {history.map((record, i) => (
                      <option key={record.id} value={i}>
                        {timestamp(record.savedAt)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="revision-data">
                  <b>{version.document.title}</b>
                  <p>{version.document.subject}</p>
                  <p>{version.document.recipientName}</p>
                </div>
                <p className="revision-note">
                  {t(
                    'Herstellen maakt dit je huidige concept. De tien vorige versies blijven beschikbaar, zonder handtekening. Bestaande bestellingen en taken wijzigen niet.',
                    'Die ausgewählte Version wird zum aktuellen Entwurf. Die letzten zehn Versionen bleiben ohne Unterschrift erhalten. Bestellungen und Aufgaben bleiben unverändert.',
                  )}
                </p>
                <button className="revision-clear" onClick={() => setClear(true)}>
                  <Trash2 size={13} />
                  {t('Geschiedenis wissen', 'Verlauf löschen')}
                </button>
              </div>
              <A4Preview key={version.id} {...version.document} date={version.savedAt} />
            </div>
          )}
          {error && (
            <p className="form-error" role="alert">
              {t(
                'Actie mislukt. Controleer de laatste wijzigingen.',
                'Aktion fehlgeschlagen. Prüfe die letzten Änderungen.',
              )}
            </p>
          )}
          <div className="modal-actions">
            <button
              type="button"
              disabled={busy}
              className="cb-btn cb-btn-ghost"
              onClick={() => (clear ? setClear(false) : close())}
            >
              {t('Annuleren', 'Abbrechen')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handle}
              className={`cb-btn ${clear ? 'cb-btn-danger' : 'cb-btn-violet'}`}
            >
              {clear ? (
                t('Wissen', 'Löschen')
              ) : (
                <>
                  <RotateCcw size={15} />
                  {t('Herstellen', 'Wiederherstellen')}
                </>
              )}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
