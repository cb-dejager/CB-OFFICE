'use client';

import { useEffect, useState } from 'react';
import { useOffice } from '@/components/OfficeProvider';
import type { PaperlessDoc, PaperlessStatus } from '@/lib/paperless';
import './archive.css';

export function PaperlessArchive() {
  const { t, locale } = useOffice();
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState<PaperlessStatus | null>(null);
  const [page, setPage] = useState(1);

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
  }, [term, page]);

  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(locale === 'de' ? 'de-DE' : 'nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <main className="archive-page">
      <header>
        <h1>{t('Archief', 'Archiv')}</h1>
        <p>{t('Documenten uit het archief, alleen lezen.', 'Dokumente aus dem Archiv, nur lesend.')}</p>
      </header>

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
