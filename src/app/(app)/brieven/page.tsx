'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Copy,
  Download,
  FileText,
  Files,
  Mail,
  Pencil,
  Plus,
  Search,
  Signature,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useOffice } from '@/components/OfficeProvider';
import { api, Confirm, Empty, Loading, PageHead, useList } from '@/components/UI';
import { MailLetter } from '@/components/MailLetter';
import { Flag } from '@/components/BrandHeader';
import { normalizeDraft, completeAddress } from '@/lib/drafts';
import { formatDay, statusName, type Letter } from '@/lib/office';
import { downloadPdf } from '@/lib/printing';
import '@/components/library.css';

export default function Documents() {
  const { t, de } = useOffice();
  const { items, loading, failed, reload } = useList('letters');
  const router = useRouter();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [remove, setRemove] = useState<Letter>();
  const [email, setEmail] = useState<Letter>();
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState('');
  const filtered = items.filter(
    (l) =>
      (filter === 'all' ||
        (filter === 'signed' && !!l.signature) ||
        [l.locale, l.kind, l.status].includes(filter)) &&
      [l.title, l.subject, l.recipientName, l.body].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  );
  async function duplicate(doc: Letter) {
    setCopying(true);
    setError('');
    try {
      const { letter } = await api<{ letter: Letter }>('letters', 'POST', {
        ...normalizeDraft(doc),
        signature: '',
        title: `${doc.title.slice(0, 230)} (${t('kopie', 'Kopie')})`,
      });
      router.push(`/brieven/${letter.id}`);
    } catch {
      setCopying(false);
      setError(t('Kopiëren mislukt.', 'Kopieren fehlgeschlagen.'));
    }
  }
  const copyLabel = t('Dupliceren', 'Duplizieren'),
    deleteLabel = t('Verwijderen', 'Löschen');
  return (
    <>
      <PageHead
        title={t('Documenten', 'Dokumente')}
        sub={t('Je opgeslagen brieven en formulieren.', 'Deine gespeicherten Briefe und Formulare.')}
      >
        <Link className="cb-btn cb-btn-ghost" href="/generator?start=ai">
          <Sparkles size={15} />
          {t('Vraag AI', 'KI fragen')}
        </Link>
        <Link className="cb-btn cb-btn-violet" href="/brieven/nieuw">
          <Plus size={16} />
          {t('Nieuwe brief', 'Neuer Brief')}
        </Link>
      </PageHead>
      <div className="search-row">
        <div className="flex-field">
          <Search size={17} />
          <input
            aria-label={t('Zoeken', 'Suche')}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Zoek op onderwerp of ontvanger', 'Nach Betreff oder Empfänger suchen')}
          />
        </div>
        <select
          value={filter}
          aria-label={t('Filter op', 'Filtern')}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">{t('Alle documenten', 'Alle Dokumente')}</option>
          <option value="letter">{t('Brieven', 'Briefe')}</option>
          <option value="form">{t('Formulieren', 'Formulare')}</option>
          <option value="signed">{t('Ondertekend', 'Unterschrieben')}</option>
          <option value="nl">{t('Nederlands', 'Niederländisch')}</option>
          <option value="de">{t('Duits', 'Deutsch')}</option>
          {['draft', 'paid', 'sent'].map((s) => (
            <option key={s} value={s}>
              {statusName(s, de)}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {failed || loading ? (
        <Loading failed={failed} retry={reload} />
      ) : !filtered.length ? (
        <div className="cb-card">
          <Empty
            icon={Files}
            title={
              items.length
                ? t('Geen resultaten', 'Keine Treffer')
                : t('Nog geen documenten', 'Noch keine Dokumente')
            }
          >
            {items.length ? (
              <button
                className="mini-link"
                onClick={() => {
                  setQ('');
                  setFilter('all');
                }}
              >
                {t('Filters wissen', 'Filter löschen')}
              </button>
            ) : (
              <Link className="mini-link" href="/sjablonen">
                {t('Start met een sjabloon', 'Mit einer Vorlage starten')}
              </Link>
            )}
          </Empty>
        </div>
      ) : (
        <div className="library-grid">
          {filtered.map((l) => {
            const href = `/brieven/${l.id}`;
            return (
              <article key={l.id} className="library-card cb-card cb-card-hover">
                <div className="library-info">
                  <span className="soft-icon">
                    <FileText size={20} />
                  </span>
                  <Flag country={l.locale || 'nl'} />
                  <span>{l.kind === 'form' ? t('Formulier', 'Formular') : statusName(l.status, de)}</span>
                  {l.signature && (
                    <span className="document-signed" title={t('Ondertekend', 'Unterschrieben')}>
                      <Signature size={15} />
                      <span>{t('Ondertekend', 'Unterschrieben')}</span>
                    </span>
                  )}
                  <span className="ml-auto">{formatDay(l.updatedAt, de)}</span>
                </div>
                <Link href={href} className="library-copy">
                  <h2>{l.title}</h2>
                  <p>{l.recipientName || l.subject}</p>
                  <p>{l.body}</p>
                </Link>
                <div className="library-actions document-tools">
                  <Link href={href} className="cb-btn cb-btn-ink" aria-label={t('Bewerken', 'Bearbeiten')}>
                    <Pencil size={14} />
                    <span>{t('Bewerken', 'Bearbeiten')}</span>
                  </Link>
                  <Link
                    className="icon-ctrl"
                    aria-label={t('Per post', 'Per Post')}
                    title={t('Per post', 'Per Post')}
                    href={completeAddress(l) ? `/checkout?letterId=${l.id}` : href}
                  >
                    <Send size={16} />
                  </Link>
                  <button
                    className="icon-ctrl"
                    disabled={!l.body}
                    title="E-mail"
                    aria-label="E-mail"
                    onClick={() => setEmail(l)}
                  >
                    <Mail size={16} />
                  </button>
                  <button
                    className="icon-ctrl"
                    title="PDF"
                    aria-label="PDF"
                    disabled={!l.body}
                    onClick={() =>
                      downloadPdf([l], l.title).catch(() =>
                        setError(t('Download mislukt.', 'Download fehlgeschlagen.')),
                      )
                    }
                  >
                    <Download size={16} />
                  </button>
                  <button
                    className="icon-ctrl"
                    disabled={copying}
                    title={copyLabel}
                    aria-label={copyLabel}
                    onClick={() => duplicate(l)}
                  >
                    <Copy size={16} />
                  </button>
                  <button
                    className="icon-ctrl trash"
                    title={deleteLabel}
                    aria-label={deleteLabel}
                    onClick={() => setRemove(l)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {remove && (
        <Confirm
          name={remove.title}
          onClose={() => setRemove(undefined)}
          onAccept={async () => {
            await api(`letters/${remove.id}`, 'DELETE');
            await reload();
          }}
        />
      )}
      {email && (
        <MailLetter
          id={email.id}
          revision={email.updatedAt}
          letter={normalizeDraft(email)}
          onClose={() => setEmail(undefined)}
        />
      )}
    </>
  );
}
