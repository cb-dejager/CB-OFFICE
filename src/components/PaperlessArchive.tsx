'use client';

import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { useOffice } from '@/components/OfficeProvider';
import type { PaperlessDoc, PaperlessStatus } from '@/lib/paperless';
import './archive.css';

export function PaperlessArchive() {
  const { t, locale } = useOffice();
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState<PaperlessStatus | null>(null);
  const [page, setPage] = useState(1);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let live = true;
    const params = new URLSearchParams({ page: String(page) });
    if (term) params.set('q', term);
    fetch(`/api/paperless/documents?${params}`)
      .then((r) => r.json())
      .then((s: PaperlessStatus) => live && setStatus(s))
      .catch(() => live && setStatus({ configured: true, ok: false, reason: 'netwerk' }));
    return () => {
      live = false;
    };
  }, [term, page, refresh]);

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setUploadError('');
    try {
      const data = new FormData();
      data.append('file', file);
      const res = await fetch('/api/paperless/upload', { method: 'POST', body: data });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setUploadError(
          res.status === 413 || res.status === 415
            ? t('Bestand te groot of ongeldig formaat (PDF, PNG, JPEG, TIFF; max 16 MB).', 'Datei zu groß oder ungültiges Format (PDF, PNG, JPEG, TIFF; max. 16 MB).')
            : body?.reason === 'paperless-502' || res.status === 502
              ? t('Archiveren bij Paperless is niet gelukt.', 'Das Archivieren in Paperless ist fehlgeschlagen.')
              : t('Uploaden is niet gelukt. Probeer het later opnieuw.', 'Hochladen fehlgeschlagen. Bitte später erneut versuchen.'),
        );
        return;
      }
      setRefresh((n) => n + 1);
    } catch {
      setUploadError(t('Uploaden is niet gelukt. Probeer het later opnieuw.', 'Hochladen fehlgeschlagen. Bitte später erneut versuchen.'));
    } finally {
      setUploading(false);
    }
  }

  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(locale === 'de' ? 'de-DE' : 'nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <main className="archive-page">
      <header>
        <h1>{t('Archief', 'Archiv')}</h1>
        <p>
          {t(
            'Je persoonlijke archief. Alleen documenten met jouw eigen tag worden getoond.',
            'Dein persönliches Archiv. Es werden nur Dokumente mit deinem eigenen Tag angezeigt.',
          )}
        </p>
      </header>
      <div className="archive-upload" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '0.75rem' }}>
        <input
          ref={fileInput}
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/tiff"
          hidden
          onChange={upload}
        />
        <button type="button" className="cb-btn cb-btn-violet" disabled={uploading} onClick={() => fileInput.current?.click()}>
          <Upload size={15} aria-hidden="true" />
          {uploading ? t('Uploaden…', 'Hochladen…') : t('Scan archiveren', 'Scan archivieren')}
        </button>
        {uploadError && (
          <span className="cb-field-error" role="alert">
            {uploadError}
          </span>
        )}
      </div>

      <form
        className="archive-search"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setTerm(q);
        }}
      >
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('Zoek op titel of inhoud', 'Suche nach Titel oder Inhalt')}
          aria-label={t('Zoeken', 'Suchen')}
        />
        <button type="submit">{t('Zoeken', 'Suchen')}</button>
      </form>

      {!status && <p className="archive-note">{t('Laden…', 'Laden…')}</p>}

      {status && !status.configured && (
        <p className="archive-note">
          {t(
            'Het archief is nog niet gekoppeld. De beheerder stelt de koppeling in.',
            'Das Archiv ist noch nicht verbunden. Der Administrator richtet die Verbindung ein.',
          )}
        </p>
      )}

      {status && status.configured && !status.ok && (
        <p className="archive-note archive-error">
          {t('Het archief is nu niet bereikbaar. Probeer het later opnieuw.', 'Das Archiv ist momentan nicht erreichbar. Versuchen Sie es später erneut.')}
        </p>
      )}

      {status && status.configured && status.ok && (
        <>
          {status.results.length === 0 ? (
            <p className="archive-note">{t('Geen documenten gevonden.', 'Keine Dokumente gefunden.')}</p>
          ) : (
            <ul className="archive-list">
              {status.results.map((d: PaperlessDoc) => (
                <li key={d.id}>
                  <div className="archive-title">{d.title}</div>
                  <div className="archive-meta">
                    {[d.correspondent, d.documentType, date(d.created)].filter(Boolean).join(' · ')}
                  </div>
                  {d.tags.length > 0 && (
                    <div className="archive-tags">
                      {d.tags.map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <nav className="archive-pager" aria-label={t('Paginering', 'Seiten')}>
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              {t('Vorige', 'Zurück')}
            </button>
            <span>
              {page} / {Math.max(1, Math.ceil(status.total / 25))}
            </span>
            <button type="button" disabled={page * 25 >= status.total} onClick={() => setPage((p) => p + 1)}>
              {t('Volgende', 'Weiter')}
            </button>
          </nav>
        </>
      )}
    </main>
  );
}
