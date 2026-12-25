'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight, BookOpenText, BriefcaseBusiness, ChevronRight, ClipboardList, Euro, Eye,
  FilePlus2, FileSearch, HeartPulse, House, Landmark, Mail, Search, ShoppingBag, X,
} from 'lucide-react';
import { TEMPLATES, type Template } from '@/lib/templates';
import { useOffice } from './OfficeProvider';
import { Flag } from './BrandHeader';
import { Modal, PageHead } from './UI';
import './templates.css';

const themes: Record<string, { de: string; icon: string; color: string }> = {
  Wonen: { de: 'Wohnen', icon: 'house', color: '#e7ddff' },
  Werk: { de: 'Arbeit', icon: 'briefcase', color: '#fde4ca' },
  Belasting: { de: 'Steuern', icon: 'classical_building', color: '#e6e5ff' },
  Zorg: { de: 'Gesundheit', icon: 'stethoscope', color: '#ceeaff' },
  Factuur: { de: 'Rechnung', icon: 'euro_banknote', color: '#cbf3e7' },
  Consument: { de: 'Verbraucher', icon: 'shopping_bags', color: '#ffe1e8' },
  Formulier: { de: 'Formulare', icon: 'clipboard', color: '#ffe6c8' },
  Algemeen: { de: 'Allgemein', icon: 'envelope', color: '#e3ebff' },
};
const matchText = (v: string) =>
  v.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replaceAll('ß', 'ss');
function summary(item: Template, german: boolean) {
  const text = (german ? item.bodyDe : item.bodyNl)
    .replace(/^(Geachte|Sehr geehrte).*?\n\n/, '')
    .split('\n\n')[0];
  return text.charAt(0).toUpperCase() + text.slice(1);
}
function example(text: string) {
  return text
    .split(/(\[[^\]]+\])/)
    .map((part, index) => (part.startsWith('[') ? <mark key={index}>{part}</mark> : part));
}

export function CategoryImage({ category }: { category: string }) {
  const item = themes[category];
  const icons = {
    house: House,
    briefcase: BriefcaseBusiness,
    classical_building: Landmark,
    stethoscope: HeartPulse,
    euro_banknote: Euro,
    shopping_bags: ShoppingBag,
    clipboard: ClipboardList,
    envelope: Mail,
  };
  const Icon = icons[item.icon as keyof typeof icons] || Mail;
  return (
    <span className="template-glyph" style={{ background: item.color }}>
      <Icon size={30} strokeWidth={1.7} aria-hidden="true" />
    </span>
  );
}

function TextLanguage({ locale, onChange }: { locale: string; onChange: (v: string) => void }) {
  const { t } = useOffice();
  return (
    <div className="gallery-lang" role="group" aria-label={t('Taal van de sjablonen', 'Vorlagensprache')}>
      {['nl', 'de'].map((lang) => (
        <button type="button" key={lang} aria-pressed={locale === lang} onClick={() => onChange(lang)}>
          <Flag country={lang} />
          {lang.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

export function TemplateLibrary({ personal = false }: { personal?: boolean }) {
  const { t } = useOffice();
  const blank = personal ? '/brieven/nieuw' : '/gratis?start=write';
  return (
    <>
      {personal ? (
        <PageHead
          title={t('Sjablonen', 'Vorlagen')}
          sub={t(
            'Kies je brief en vul de ontbrekende gegevens in.',
            'Wähle deinen Brief und ergänze die offenen Angaben.',
          )}
        >
          <Link href={blank} className="cb-btn cb-btn-violet">
            <FilePlus2 size={16} />
            {t('Blanco brief', 'Leerer Brief')}
          </Link>
        </PageHead>
      ) : (
        <section className="gallery-hero site-width">
          <div>
            <span>
              <BookOpenText size={17} />
              {t('Sjablonen', 'Vorlagen')} · NL / DE
            </span>
            <h1>
              {t('Geef je brief', 'Ein guter Start')} <em>{t('een voorsprong.', 'für deinen Brief.')}</em>
            </h1>
            <p>
              {t(
                'Kies een sjabloon, vul je gegevens in en zet je handtekening. Zonder account, in het Nederlands of Duits.',
                'Wähle eine Vorlage, ergänze deine Angaben und unterschreibe. Ohne Konto, auf Deutsch oder Niederländisch.',
              )}
            </p>
          </div>
          <Image alt="" unoptimized priority src="/art/signature-studio.svg" width={382} height={382} />
        </section>
      )}
      <div className={personal ? 'gallery-inside' : 'gallery-area'}>
        <div className={personal ? '' : 'site-width'}>
          <Collection personal={personal} />
        </div>
      </div>
    </>
  );
}
export function TemplatePicker({
  initial,
  onChoose,
  close,
}: {
  initial: string;
  onChoose: (id: string, lang: string) => void;
  close: () => void;
}) {
  const { t } = useOffice();
  return (
    <Modal wide title={t('Kies een sjabloon', 'Vorlage auswählen')} onClose={close}>
      <Collection initial={initial} onChoose={onChoose} />
    </Modal>
  );
}
function Collection({
  personal = false,
  initial,
  onChoose,
}: {
  personal?: boolean;
  initial?: string;
  onChoose?: (id: string, lang: string) => void;
}) {
  const { t, locale, de } = useOffice();
  const [chosen, setChosen] = useState(initial || '');
  const language = chosen || locale;
  const german = language === 'de';
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<Template>();
  const filtered = TEMPLATES.filter(
    (item) =>
      (!filter || item.category === filter) &&
      matchText(Object.values(item).join(' ')).includes(matchText(query).trim()),
  );
  const label = (key: string) => (de ? themes[key].de : key);
  const target = (item: Template) =>
    `${personal ? '/brieven/nieuw' : '/gratis'}?template=${item.id}&lang=${language}`;
  const name = (item: Template) => (german ? item.titleDe : item.titleNl);
  const openLabel = t('Gebruik sjabloon', 'Vorlage nutzen');
  return (
    <div className={onChoose ? 'gallery compact-collection' : 'gallery'}>
      <div className="gallery-search">
        <div className="gallery-search-box">
          <Search size={18} />
          <input
            value={query}
            placeholder={t('Zoek sjabloon…', 'Vorlage suchen…')}
            aria-label={t('Zoek een sjabloon', 'Vorlage suchen')}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t('Zoekterm wissen', 'Suche löschen')}
            >
              <X size={17} />
            </button>
          )}
        </div>
        <TextLanguage locale={language} onChange={setChosen} />
      </div>
      <div className="gallery-filter" role="group" aria-label={t('Categorie', 'Kategorie')}>
        {['', ...Object.keys(themes)].map((key) => (
          <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {key ? label(key) : t('Alle', 'Alle')}
          </button>
        ))}
      </div>
      <div className="gallery-count" role="status">
        {filtered.length} {filtered.length === 1 ? t('sjabloon', 'Vorlage') : t('sjablonen', 'Vorlagen')}{' '}
        <span />
      </div>
      {!filtered.length ? (
        <div className="template-empty">
          <FileSearch />
          <b>{t('Geen sjablonen gevonden', 'Keine Vorlagen gefunden')}</b>
          <button
            type="button"
            className="mini-link"
            onClick={() => {
              setQuery('');
              setFilter('');
            }}
          >
            {t('Toon alle sjablonen', 'Alle Vorlagen anzeigen')}
          </button>
        </div>
      ) : onChoose ? (
        <div className="template-options">
          {filtered.map((item) => (
            <button type="button" key={item.id} onClick={() => onChoose(item.id, language)}>
              <CategoryImage category={item.category} />
              <span>
                <b>{name(item)}</b>
                <small>
                  {label(item.category)} · {language.toUpperCase()}
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
          ))}
        </div>
      ) : (
        <div className="gallery-results">
          {filtered.map((item) => (
            <article key={item.id} className="template-tile">
              <div className="tile-top">
                <CategoryImage category={item.category} />
                <span>{label(item.category)}</span>
                <Flag country={language} />
              </div>
              <button type="button" className="tile-read" onClick={() => setView(item)}>
                <span>{name(item)}</span>
                <small>{summary(item, german)}</small>
              </button>
              <div className="tile-actions">
                <Link href={target(item)}>
                  {openLabel} <ArrowRight size={15} />
                </Link>
                <button
                  type="button"
                  aria-label={`${t('Voorbeeld', 'Vorschau')}: ${name(item)}`}
                  onClick={() => setView(item)}
                  title={t('Voorbeeld', 'Vorschau')}
                >
                  <Eye size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {view && (
        <Modal title={name(view)} onClose={() => setView(undefined)}>
          <div className="tile-preview">
            <div>
              <CategoryImage category={view.category} />
              <TextLanguage locale={language} onChange={setChosen} />
            </div>
            <b>{example(german ? view.subjectDe : view.subjectNl)}</b>
            <p>{example(german ? view.bodyDe : view.bodyNl)}</p>
          </div>
          <div className="modal-actions">
            <Link className="cb-btn cb-btn-violet" href={target(view)}>
              {openLabel}
              <ArrowRight size={16} />
            </Link>
          </div>
        </Modal>
      )}
    </div>
  );
}
