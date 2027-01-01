'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowUpRight,
  CheckCheck,
  Download,
  Eye,
  Package,
  Printer,
  RotateCw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { Flag } from './BrandHeader';
import { api, Confirm, Empty, Loading, Modal, PageHead, useList } from './UI';
import { A4Preview } from './A4Preview';
import { useOffice } from './OfficeProvider';
import { downloadPdf } from '@/lib/printing';
import { formatDay, isTest, orderMail, statusName, type Order } from '@/lib/office';
import { euros, routeName, postCarrier } from '@/lib/post';
import { exportReport } from '@/lib/report';
import './orders.css';

function open(order: Order) {
  return ['printed', 'paid', 'test'].includes(order.status || '');
}

export function OrderDesk({ admin = false }: { admin?: boolean }) {
  const { t, de } = useOffice();
  const { items: orders, loading, failed, reload } = useList('orders', admin ? '?scope=admin' : '');
  const { checkout } = useOffice();
  const [proof, setProof] = useState(checkout !== 'live');
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [region, setRegion] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [active, setActive] = useState<{ order: Order; action: 'show' | 'cancel' | 'send' | 'remove' }>();
  const queue = admin ? orders.filter((order) => isTest(order) === proof) : orders;
  const filtered = queue.filter(
    (o) =>
      (!filter || o.status === filter) &&
      (!region || o.recipientCountry === region) &&
      [o.orderNumber, o.recipientName, o.subject]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const printable = filtered.filter(open);
  const printSet = printable.filter((order) => selected.includes(order.id) && open(order));
  const fullySelected = printable.length > 0 && printSet.length === printable.length;
  async function print(set: Order[]) {
    setError('');
    setWorking(true);
    try {
      await downloadPdf(
        set.map((o) => ({ ...orderMail(o), proof: admin && isTest(o) })),
        set.length > 1 ? 'CollaBrains Office - printbundel' : set[0].orderNumber,
      );
    } catch {
      setError(
        t('Download mislukt. Probeer het opnieuw.', 'Download fehlgeschlagen. Bitte erneut versuchen.'),
      );
    } finally {
      setWorking(false);
    }
  }
  function close() {
    setActive(undefined);
    setError('');
  }
  async function update(order: Order, status: string, trackingCode = '') {
    if (working) return;
    setWorking(true);
    setError('');
    try {
      await api(`orders/${order.id}`, 'PUT', { status, trackingCode });
      close();
      setSelected((old) => old.filter((i) => i !== order.id));
      await reload();
    } catch {
      setError(
        t(
          'De status kon niet worden gewijzigd. Vernieuw het overzicht.',
          'Status nicht geändert. Aktualisiere die Übersicht.',
        ),
      );
    } finally {
      setWorking(false);
    }
  }
  return (
    <>
      <PageHead
        title={admin ? t('Printkamer', 'Druckraum') : t('Bestellingen', 'Bestellungen')}
        sub={
          admin
            ? t('Controleer de printopdrachten per bestemming.', 'Prüfe die Druckaufträge nach Zielland.')
            : t(
                'Volg je verzendingen of download een kopie van je brief.',
                'Verfolge deine Sendungen oder lade eine Kopie deines Briefs herunter.',
              )
        }
      >
        <button
          className="icon-ctrl"
          onClick={() => {
            setSelected([]);
            setError('');
            void reload();
          }}
          title={t('Vernieuwen', 'Aktualisieren')}
          aria-label={t('Vernieuwen', 'Aktualisieren')}
        >
          <RotateCw size={16} />
        </button>
        {admin ? (
          <button
            className="cb-btn cb-btn-violet"
            disabled={!printSet.length || working}
            onClick={() => print(printSet)}
          >
            <Printer size={16} />
            {t('Printbundel', 'Druckpaket')} ({printSet.length})
          </button>
        ) : (
          <Link className="cb-btn cb-btn-violet" href="/brieven">
            <Send size={16} />
            {t('Brief versturen', 'Brief senden')}
          </Link>
        )}
      </PageHead>
      {admin && (
        <div className="order-scope">
          <div className="pill-list">
            {[false, true].map((test) => (
              <button
                key={String(test)}
                type="button"
                aria-pressed={proof === test}
                onClick={() => {
                  setSelected([]);
                  setProof(test);
                  setFilter('');
                  setRegion('');
                  setSearch('');
                }}
              >
                {test ? t('Testorders', 'Testaufträge') : t('Echte orders', 'Echte Aufträge')} ·{' '}
                {orders.filter((o) => isTest(o) === test).length}
              </button>
            ))}
          </div>
          <button
            className="mini-link"
            disabled={!filtered.length}
            onClick={() => exportReport(filtered, de)}
          >
            <Download size={14} />
            CSV
          </button>
        </div>
      )}
      {admin && (
        <p className="notice mb-5">
          {t(
            'Print enkelzijdig op A4 op 100%. Een download wijzigt de status niet. Testorders zijn nooit voor fysieke verzending.',
            'Einseitig auf A4 bei 100 % drucken. Ein Download ändert den Status nicht. Testaufträge nicht versenden.',
          )}
        </p>
      )}
      {(orders.length > 0 || admin) && (
        <div className="search-row order-search">
          <div className="flex-field">
            <Search size={17} />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setSelected([]);
              }}
              placeholder={t('Zoek op nummer of naam', 'Nummer oder Name')}
              aria-label={t('Zoeken', 'Suche')}
            />
          </div>
          <select
            aria-label={t('Land', 'Land')}
            value={region}
            onChange={(e) => {
              setRegion(e.target.value);
              setSelected([]);
            }}
          >
            <option value="">{t('Alle landen', 'Alle Länder')}</option>
            <option value="NL">{t('Nederland', 'Niederlande')}</option>
            <option value="DE">{t('Duitsland', 'Deutschland')}</option>
          </select>
          <select
            aria-label="Status"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setSelected([]);
            }}
          >
            <option value="">{t('Alle statussen', 'Alle Status')}</option>
            {['test', 'paid', 'pending', 'processing', 'printed', 'sent', 'cancelled', 'failed', 'expired']
              .filter((s) => queue.some((o) => o.status === s))
              .map((s) => (
                <option key={s} value={s}>
                  {statusName(s, de)}
                </option>
              ))}
          </select>
        </div>
      )}
      {admin && printable.length > 0 && (
        <div className="flex items-center justify-between gap-4 mb-5 text-sm">
          <label className="inline-flex items-center gap-2 text-sm text-mute">
            <input
              type="checkbox"
              checked={fullySelected}
              onChange={(e) => setSelected(e.target.checked ? printable.map((o) => o.id) : [])}
            />
            {t('Open opdrachten selecteren', 'Offene Aufträge auswählen')}
          </label>
          <span>{printSet.reduce((total, job) => total + job.pageCount, 0)} × A4</span>
        </div>
      )}
      {error && !active && (
        <p role="alert" className="form-error mb-3">
          {error}
        </p>
      )}
      {loading || failed ? (
        <Loading failed={failed} retry={reload} />
      ) : !filtered.length ? (
        <div className="cb-card">
          <Empty
            title={
              queue.length
                ? t('Geen resultaten', 'Keine Treffer')
                : t('Nog geen bestellingen', 'Noch keine Bestellungen')
            }
            icon={Package}
          >
            {!admin && !orders.length && (
              <Link href="/generator" className="mini-link">
                {t('Maak een brief', 'Brief erstellen')} →
              </Link>
            )}
          </Empty>
        </div>
      ) : (
        <div className="orders-list">
          {filtered.map((order) => (
            <article className="cb-card order-card" key={order.id}>
              <div className="order-top">
                {admin && (
                  <input
                    type="checkbox"
                    aria-label={order.orderNumber}
                    checked={selected.includes(order.id)}
                    disabled={!open(order)}
                    onChange={(e) =>
                      setSelected((old) =>
                        e.target.checked ? [...old, order.id] : old.filter((id) => id !== order.id),
                      )
                    }
                  />
                )}
                {admin ? (
                  <span className="font-bold text-ink">{order.orderNumber}</span>
                ) : (
                  <Link className="mini-link" href={`/bestellingen/${order.id}`}>
                    {order.orderNumber}
                    <ArrowUpRight size={14} />
                  </Link>
                )}
                <span>{formatDay(order.createdAt, de)}</span>
                <span
                  className={`cb-chip ml-auto ${order.status === 'sent' ? 'cb-chip-ok' : 'cb-chip-violet'}`}
                >
                  {isTest(order) && order.status !== 'test' ? 'Test · ' : ''}
                  {statusName(order.status, de)}
                </span>
              </div>
              <div className="order-main">
                <div className="min-w-0 flex-1">
                  <h2>
                    <Flag country={order.recipientCountry} />
                    {order.recipientName}
                  </h2>
                  <p>{order.subject}</p>
                  <p>
                    {postCarrier(order.recipientCountry)} · {routeName(order.shippingMethod, de)} ·{' '}
                    {order.pageCount} × A4 · {euros(order.priceCents || 0, de)}
                  </p>
                  {order.trackingCode && <p className="font-bold">Track & trace: {order.trackingCode}</p>}
                  {order.barcode && (
                    <p>
                      {t('Poststuk', 'Sendung')} <b>{order.barcode}</b>
                      {order.labelStatus === 'failed' && (
                        <span className="text-danger">
                          {' '}
                          · {t('label mislukt', 'Label fehlgeschlagen')}
                        </span>
                      )}
                    </p>
                  )}
                  {admin && order.barcode && (
                    <div className="mt-2 flex flex-wrap gap-3">
                      <a
                        className="mini-link"
                        href={`/api/orders/${order.id}/document`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t('Print-pdf', 'Druck-PDF')} <ArrowUpRight size={14} />
                      </a>
                      <a
                        className="mini-link"
                        href={`/api/orders/${order.id}/label`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t('Label', 'Label')} <ArrowUpRight size={14} />
                      </a>
                      <button
                        className="mini-link"
                        onClick={async () => {
                          await api(`orders/${order.id}/label`, 'POST', {}).catch(() => {});
                          reload();
                        }}
                      >
                        {t('Label opnieuw', 'Label erneut')}
                      </button>
                    </div>
                  )}
                  {!admin && (
                    <Link className="mini-link mt-2" href={`/bestellingen/${order.id}`}>
                      {order.status === 'pending'
                        ? t('Verder met betalen', 'Zahlung fortsetzen')
                        : t('Volg bestelling', 'Bestellung verfolgen')}
                      <ArrowUpRight size={14} />
                    </Link>
                  )}
                </div>
                <div className="button-row">
                  <button
                    className="cb-btn cb-btn-ghost"
                    onClick={() => setActive({ order, action: 'show' })}
                  >
                    <Eye size={16} />
                    {t('Voorbeeld', 'Vorschau')}
                  </button>
                  <button className="cb-btn cb-btn-ink" disabled={working} onClick={() => print([order])}>
                    <Download size={16} />
                    PDF
                  </button>
                  {admin && isTest(order) ? (
                    <button
                      title={t('Verwijderen', 'Löschen')}
                      aria-label={t('Verwijderen', 'Löschen')}
                      className="icon-ctrl trash"
                      onClick={() => setActive({ order, action: 'remove' })}
                    >
                      <Trash2 size={16} />
                    </button>
                  ) : order.status === 'test' ? (
                    <button
                      onClick={() => setActive({ order, action: 'cancel' })}
                      className="text-xs font-bold text-danger"
                    >
                      {t('Annuleren', 'Stornieren')}
                    </button>
                  ) : null}
                </div>
              </div>
              {admin && open(order) && (
                <div className="button-row justify-end border-t pt-4">
                  {order.status !== 'printed' ? (
                    <button
                      className="cb-btn cb-btn-ghost"
                      disabled={working}
                      onClick={() => update(order, 'printed')}
                    >
                      {t('Markeer als geprint', 'Als gedruckt markieren')}
                    </button>
                  ) : (
                    <button
                      className="cb-btn cb-btn-violet"
                      onClick={() => setActive({ order, action: 'send' })}
                    >
                      <CheckCheck size={15} />
                      {isTest(order)
                        ? t('Verzending simuleren', 'Versand simulieren')
                        : t('Afgifte bevestigen', 'Übergabe bestätigen')}
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {active?.action === 'show' && (
        <Modal title={active.order.orderNumber} onClose={close} wide>
          <A4Preview {...orderMail(active.order)} />
          {error && <p className="form-error">{error}</p>}
          <div className="modal-actions">
            <button className="cb-btn cb-btn-ink" onClick={() => print([active.order])}>
              <Download size={16} /> PDF
            </button>
          </div>
        </Modal>
      )}
      {active?.action === 'remove' && admin && (
        <Confirm
          name={active.order.orderNumber}
          onClose={close}
          onAccept={async () => {
            await api(`orders/${active.order.id}`, 'DELETE');
            await reload();
          }}
        />
      )}
      {active?.action === 'send' && admin && (
        <Modal title={active.order.orderNumber} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void update(active.order, 'sent', String(new FormData(e.currentTarget).get('code') || ''));
            }}
          >
            <p className="mb-5 text-sm text-mute">
              {isTest(active.order)
                ? t(
                    'Alleen voor de demo. Er wordt geen brief verstuurd.',
                    'Nur Demo. Es wird kein Brief verschickt.',
                  )
                : t(
                    'Bevestig alleen de overdracht aan de vervoerder als de brief is afgegeven.',
                    'Nur nach tatsächlicher Übergabe an den Zusteller bestätigen.',
                  )}
            </p>
            <label className="form-label">
              {active.order.shippingMethod === 'registered' && !isTest(active.order)
                ? t('Track & trace-code *', 'Sendungsnummer *')
                : t('Track & trace-code (optioneel)', 'Sendungsnummer (optional)')}
              <input
                name="code"
                required={active.order.shippingMethod === 'registered' && !isTest(active.order)}
                minLength={5}
                maxLength={45}
                pattern="[A-Za-z0-9\-]{5,45}"
                defaultValue={active.order.trackingCode || ''}
              />
            </label>
            {error && <p className="form-error">{error}</p>}
            <div className="modal-actions">
              <button className="cb-btn cb-btn-ghost" type="button" onClick={close}>
                {t('Terug', 'Zurück')}
              </button>
              <button disabled={working} className="cb-btn cb-btn-violet">
                {t('Bevestigen', 'Bestätigen')}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {active?.action === 'cancel' && (
        <Modal title={t('Testbestelling annuleren?', 'Testauftrag stornieren?')} onClose={close}>
          <p className="text-sm text-mute">
            {active.order.orderNumber} · {active.order.recipientName}
          </p>
          {error && <p className="form-error">{error}</p>}
          <div className="modal-actions">
            <button className="cb-btn cb-btn-ghost" onClick={close}>
              {t('Terug', 'Zurück')}
            </button>
            <button
              className="cb-btn cb-btn-danger"
              disabled={working}
              onClick={() => update(active.order, 'cancelled')}
            >
              {t('Bevestigen', 'Bestätigen')}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
