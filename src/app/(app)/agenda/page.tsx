'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Bell,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useOffice } from '@/components/OfficeProvider';
import { Confirm, Empty, Loading, Modal, PageHead, api, useList } from '@/components/UI';
import { changeMonth, downloadCalendar, gridDays } from '@/lib/agenda';
import { type Deadline, formatDay, localDay, isDay } from '@/lib/office';
import './agenda.css';

function TaskEditor({
  item,
  date,
  close,
  afterSave,
}: {
  item?: Deadline;
  date: string;
  close: () => void;
  afterSave: (day: string, done: boolean) => Promise<void>;
}) {
  const { t } = useOffice();
  const { items: letters } = useList('letters');
  const { items: profiles } = useList('profiles');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [letter, setLetter] = useState(item?.letterId || '');
  const [sender, setSender] = useState(item?.profileId || '');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const actionDate = String(form.get('date'));
    try {
      setBusy(true);
      await api(item ? `deadlines/${item.id}` : 'deadlines', item ? 'PUT' : 'POST', {
        title: form.get('title'),
        notes: form.get('notes'),
        actionDate,
        reminderDays: Number(form.get('reminder')),
        letterId: letter,
        profileId: sender,
      });
      await afterSave(actionDate, !!item?.done);
      close();
    } catch {
      setBusy(false);
      setFailed(true);
    }
  }
  return (
    <Modal
      title={item ? t('Taak bewerken', 'Aufgabe bearbeiten') : t('Nieuwe taak', 'Neue Aufgabe')}
      onClose={close}
    >
      <form onSubmit={submit}>
        <div className="field-grid">
          <label className="form-label form-span">
            {t('Titel', 'Titel')} *
            <input
              required
              name="title"
              defaultValue={item?.title}
              maxLength={255}
              placeholder={t('Bijv. antwoord versturen', 'Z. B. Antwort senden')}
            />
          </label>
          <label className="form-label">
            {t('Actiedatum', 'Fällig am')} *
            <input required name="date" type="date" defaultValue={item?.actionDate || date} />
          </label>
          <label className="form-label">
            {t('Herinnering', 'Erinnerung')}
            <select name="reminder" defaultValue={item?.reminderDays ?? 7}>
              {[0, 1, 3, 7, 14].map((n) => (
                <option value={n} key={n}>
                  {n === 0
                    ? t('Op de dag', 'Am selben Tag')
                    : n === 1
                      ? t('1 dag vooraf', '1 Tag vorher')
                      : t(`${n} dagen vooraf`, `${n} Tage vorher`)}
                </option>
              ))}
            </select>
          </label>
          <label className="form-label form-span">
            {t('Document', 'Dokument')}
            <select
              value={letter}
              onChange={(e) => {
                setLetter(e.target.value);
                const found = letters.find((l) => l.id === e.target.value);
                if (found?.profileId) setSender(found.profileId);
              }}
            >
              <option value="">{t('Geen document', 'Kein Dokument')}</option>
              {letters.map((l) => (
                <option value={l.id} key={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          </label>
          <label className="form-label form-span">
            {t('Profiel', 'Profil')}
            <select value={sender} onChange={(e) => setSender(e.target.value)}>
              <option value="">{t('Geen profiel', 'Kein Profil')}</option>
              {profiles.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="form-label form-span">
            {t('Notitie', 'Notiz')}
            <textarea name="notes" rows={3} maxLength={3000} defaultValue={item?.notes || ''} />
          </label>
        </div>
        {failed && (
          <p role="alert" className="form-error">
            {t('Opslaan mislukt. Controleer de invoer.', 'Speichern fehlgeschlagen. Prüfe die Eingaben.')}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="cb-btn cb-btn-ghost" onClick={close}>
            {t('Annuleren', 'Abbrechen')}
          </button>
          <button className="cb-btn cb-btn-violet" disabled={busy}>
            {item ? t('Opslaan', 'Speichern') : t('Aanmaken', 'Erstellen')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Calendar() {
  const { t, de } = useOffice();
  const params = useSearchParams();
  const { items, loading, failed, reload } = useList('deadlines');
  const [editor, setEditor] = useState<Deadline | 'new' | undefined | null>(undefined);
  const [removing, setRemoving] = useState<Deadline>();
  const [filter, setFilter] = useState('open');
  const [day, setDay] = useState('');
  const today = localDay();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [error, setError] = useState(false);
  const open = items.filter((item) => !item.done);
  const reminders = open.filter((item) => item.actionDate <= localDay(item.reminderDays || 0));
  const selected =
    editor === undefined
      ? params.get('new')
        ? 'new'
        : items.find((item) => item.id === params.get('task'))
      : editor;
  const dates = gridDays(month);
  const shown = (
    filter === 'open' ? open : filter === 'due' ? reminders : items.filter((item) => item.done)
  ).filter((item) => !day || item.actionDate === day);
  const exportable = open.filter((item) => item.actionDate >= today && isDay(item.actionDate));
  const shift = (by: number) => {
    setMonth(changeMonth(month, by));
    setDay('');
  };
  async function toggle(item: Deadline) {
    try {
      setError(false);
      await api(`deadlines/${item.id}`, 'PUT', { done: !item.done });
      await reload();
    } catch {
      setError(true);
    }
  }
  return (
    <>
      <PageHead
        title={t('Agenda', 'Kalender')}
        sub={t('Houd je actiedata en herinneringen bij.', 'Behalte Termine und Erinnerungen im Blick.')}
      >
        <button
          disabled={!exportable.length}
          className="cb-btn cb-btn-ghost"
          title={t('Open taken vanaf vandaag', 'Offene Aufgaben ab heute')}
          onClick={() => downloadCalendar(exportable)}
        >
          <Download size={16} />
          {t('Exporteer .ics', 'ICS-Export')}
        </button>
        <button onClick={() => setEditor('new')} className="cb-btn cb-btn-violet">
          <Plus size={17} />
          {t('Nieuwe taak', 'Neue Aufgabe')}
        </button>
      </PageHead>
      <div className="agenda-view">
        <section className="cb-card month-card">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg capitalize">
              {new Date(month + '-01T12:00:00Z').toLocaleDateString(de ? 'de-DE' : 'nl-NL', {
                month: 'long',
                year: 'numeric',
              })}
            </h2>
            <div className="flex gap-1">
              <button
                className="icon-ctrl"
                aria-label={t('Vorige maand', 'Voriger Monat')}
                onClick={() => shift(-1)}
              >
                <ChevronLeft size={15} />
              </button>
              <button
                className="icon-ctrl"
                aria-label={t('Volgende maand', 'Nächster Monat')}
                onClick={() => shift(1)}
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
          <div className="month-grid">
            {(de
              ? ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
              : ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo']
            ).map((d) => (
              <b key={d}>{d}</b>
            ))}
            {dates.map((date) => (
              <button
                type="button"
                aria-pressed={date === day}
                aria-label={formatDay(date, de)}
                data-other={!date.startsWith(month)}
                data-today={date === today}
                key={date}
                onClick={() => {
                  setDay(day === date ? '' : date);
                  setMonth(date.slice(0, 7));
                }}
              >
                {Number(date.slice(-2))}
                {items.some((item) => item.actionDate === date) && <i />}
              </button>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between border-t pt-4 text-xs">
            <button
              className="mini-link"
              onClick={() => {
                setMonth(today.slice(0, 7));
                setDay(today);
              }}
            >
              {t('Vandaag', 'Heute')}
            </button>
            <button className="mini-link" onClick={() => setDay('')}>
              {t('Alle data', 'Alle Termine')}
            </button>
          </div>
        </section>
        <section>
          <div className="pill-list task-tabs">
            {[
              ['open', t('Open', 'Offen')],
              ['due', `${t('Herinneringen', 'Erinnerungen')} (${reminders.length})`],
              ['done', t('Afgerond', 'Erledigt')],
            ].map(([key, title]) => (
              <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {title}
              </button>
            ))}
          </div>
          {day && (
            <button className="cb-chip cb-chip-violet mb-3" onClick={() => setDay('')}>
              {formatDay(day, de)}
              <X size={12} />
            </button>
          )}
          {error && (
            <p role="alert" className="form-error">
              {t('Wijziging mislukt.', 'Änderung fehlgeschlagen.')}
            </p>
          )}
          {loading || failed ? (
            <Loading failed={failed} retry={reload} />
          ) : shown.length === 0 ? (
            <div className="cb-card">
              <Empty
                icon={CalendarDays}
                title={t('Geen taken in deze selectie', 'Keine Aufgaben in dieser Auswahl')}
              >
                <button onClick={() => setEditor('new')} className="mini-link">
                  + {t('Nieuwe taak', 'Neue Aufgabe')}
                </button>
              </Empty>
            </div>
          ) : (
            <div className="space-y-3">
              {shown.map((item) => (
                <article className="cb-card agenda-task" key={item.id}>
                  <button
                    className="task-toggle"
                    aria-pressed={!!item.done}
                    onClick={() => toggle(item)}
                    aria-label={item.done ? t('Heropenen', 'Wieder öffnen') : t('Afronden', 'Erledigen')}
                  >
                    {item.done && <Check size={16} />}
                  </button>
                  <div className="min-w-0">
                    <div className={item.done ? 'line-through opacity-60' : ''}>
                      <b>{item.title}</b>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mute">
                      <span className={!item.done && item.actionDate < today ? 'font-bold text-danger' : ''}>
                        {isDay(item.actionDate) ? formatDay(item.actionDate, de) : item.actionDate}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Bell size={12} />
                        {item.reminderDays
                          ? t(`${item.reminderDays} d. vooraf`, `${item.reminderDays} T. vorher`)
                          : t('Op de dag', 'Am selben Tag')}
                      </span>
                    </div>
                    {item.notes && <p className="mt-3 text-sm whitespace-pre-line text-mute">{item.notes}</p>}
                    {item.letterId && (
                      <Link href={`/brieven/${item.letterId}`} className="mini-link mt-3">
                        <FileText size={14} />
                        {t('Open document', 'Dokument öffnen')}
                      </Link>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <button
                      className="icon-ctrl"
                      onClick={() => setEditor(item)}
                      aria-label={t('Bewerken', 'Bearbeiten')}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="icon-ctrl trash"
                      aria-label={t('Verwijderen', 'Löschen')}
                      onClick={() => setRemoving(item)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
          <p className="mt-4 text-xs leading-relaxed text-mute">
            {t(
              'Herinneringen staan in Office. Importeer het .ics-bestand voor een melding in je eigen kalender.',
              'Erinnerungen erscheinen in Office. Importiere die ICS-Datei für Hinweise in deinem Kalender.',
            )}
          </p>
        </section>
      </div>
      {selected && (
        <TaskEditor
          date={day || today}
          item={selected === 'new' ? undefined : selected}
          close={() => setEditor(null)}
          afterSave={async (date, done) => {
            setMonth(date.slice(0, 7));
            setDay('');
            setFilter(done ? 'done' : 'open');
            await reload();
          }}
        />
      )}
      {removing && (
        <Confirm
          name={removing.title}
          onClose={() => setRemoving(undefined)}
          onAccept={async () => {
            await api(`deadlines/${removing.id}`, 'DELETE');
            await reload();
          }}
        />
      )}
    </>
  );
}
export default function AgendaPage() {
  return (
    <Suspense>
      <Calendar />
    </Suspense>
  );
}
