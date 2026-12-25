import type { Order } from './office';
import { localDay, statusName } from './office';
import { postCarrier, routeName } from './post';

// Quote, escape and neutralize spreadsheet formula prefixes. No names, postal addresses or letter contents.
function cell(value: string) {
  return `"${value.replace(/^(\s*[=+@-])/g, "'$1").replaceAll('"', '""')}"`;
}
export function exportReport(orders: Order[], de: boolean) {
  const rows = [
    de
      ? [
          'Nummer',
          'Datum',
          'Modus',
          'Status',
          'Zielland',
          'Versanddienst',
          'Versandart',
          'Seiten',
          'Eurocent',
          'Sendungsnummer',
        ]
      : [
          'Nummer',
          'Datum',
          'Modus',
          'Status',
          'Land',
          'Vervoerder',
          'Verzendwijze',
          'Pagina’s',
          'Eurocent',
          'Verzendcode',
        ],
    ...orders.map((o) => [
      o.orderNumber,
      o.createdAt,
      o.checkoutMode,
      statusName(o.status, de) || '',
      o.recipientCountry,
      postCarrier(o.recipientCountry),
      routeName(o.shippingMethod, de),
      String(o.pageCount),
      String(o.priceCents),
      o.trackingCode || '',
    ]),
  ];
  const url = URL.createObjectURL(
    new Blob(['\uFEFF' + rows.map((row) => row.map(cell).join(';')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  );
  const a = document.createElement('a');
  a.download = `collabrains-office-${localDay()}.csv`;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
