/**
 * Generates an HTML string for a Food Bundles requisition/order PDF.
 * Rendered by expo-print and shared via expo-sharing (WhatsApp, email, Files…).
 *
 * Device test (session 7): the shared requisition shows each product's photo, quantity, unit price
 * and line total. A line without a price says "price at confirmation" (never 0). All words come
 * from the caller (translated); English defaults keep older callers readable.
 */

import { formatQuantity } from './format';
import { formatMoney, formatMoneyList, sumByCurrency } from './money';

export interface RequisitionLine {
  product_name: string;
  unit: string;
  quantity_ordered: string;
  /** Decimal string; empty or "0" means no price yet ("price at confirmation"). */
  unit_price: string;
  /** ISO 4217 of unit_price. */
  currency: string;
  /** Product photo: a data URI (best, works offline) or an https URL. Anything else is ignored. */
  image?: string | null;
}

/** Every word printed on the PDF, already translated. */
export interface RequisitionPdfLabels {
  title: string;
  kitchen: string;
  deliveryDate: string;
  reference: string;
  items: string;
  /** e.g. "3 products" (plural handled by the caller). */
  itemsValue: string;
  product: string;
  quantity: string;
  unitPrice: string;
  total: string;
  totalValue: string;
  notes: string;
  priceAtConfirmation: string;
  /** Shown under the total when some lines have no price; null hides it. */
  unpricedNote: string | null;
  /** Translated status, e.g. "Confirmed"; empty hides the chip. */
  status: string;
  /** Footer, e.g. "Made with Food Bundles Chef · 17 Dec 2026". */
  footer: string;
}

export interface RequisitionPdfData {
  /** Human reference shown on the PDF (never a raw database id); null hides it. */
  reference?: string | null;
  createdAt: string;
  deliveryDate?: string | null;
  notes?: string | null;
  kitchenName: string;
  lines: RequisitionLine[];
  /** App language, for number and date formatting. */
  lang?: string;
  labels?: Partial<RequisitionPdfLabels>;
}

const DEFAULT_LABELS: RequisitionPdfLabels = {
  title: 'Requisition',
  kitchen: 'Kitchen',
  deliveryDate: 'Delivery date',
  reference: 'Reference',
  items: 'Items',
  itemsValue: '',
  product: 'Product',
  quantity: 'Quantity',
  unitPrice: 'Unit price',
  total: 'Total',
  totalValue: 'Total',
  notes: 'Notes',
  priceAtConfirmation: 'Price at confirmation',
  unpricedNote: null,
  status: '',
  footer: 'Food Bundles Chef',
};

/** True when `src` may be put in an <img>: an image data URI or an https URL. */
export function isPdfImageSource(src: string | null | undefined): src is string {
  if (!src) return false;
  return (
    /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(src) ||
    /^https:\/\/[^\s"'<>]+$/.test(src)
  );
}

/** The price of a line, or null when it has none (empty, zero or not a number). */
function linePrice(l: RequisitionLine): number | null {
  const price = parseFloat(l.unit_price);
  return Number.isFinite(price) && price > 0 ? price : null;
}

function formatDate(iso: string, lang: string | undefined): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleDateString(lang === 'rw' ? 'en-RW' : lang, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/** Builds the requisition PDF HTML (pure: no network, no clock). */
export function buildRequisitionHtml(data: RequisitionPdfData): string {
  const L: RequisitionPdfLabels = { ...DEFAULT_LABELS, ...data.labels };
  const priced = data.lines.filter((l) => linePrice(l) !== null);
  // One total per currency; amounts in different currencies are never added together.
  const totals = sumByCurrency(
    priced.map((l) => ({
      amount: parseFloat(l.quantity_ordered) * (linePrice(l) ?? 0),
      currency: l.currency,
    })),
  ).filter((m) => m.amount > 0);
  const anyImage = data.lines.some((l) => isPdfImageSource(l.image));

  const lineRows = data.lines
    .map((l) => {
      const price = linePrice(l);
      const qty = parseFloat(l.quantity_ordered);
      const total = price !== null && Number.isFinite(qty) ? qty * price : null;
      const image = isPdfImageSource(l.image)
        ? `<img class="thumb" src="${escapeHtml(l.image)}" alt="" />`
        : `<div class="thumb placeholder">${escapeHtml(initial(l.product_name))}</div>`;
      return `
        <tr>
          ${anyImage ? `<td class="img">${image}</td>` : ''}
          <td class="name">${escapeHtml(l.product_name)}</td>
          <td class="qty">${escapeHtml(formatQuantity(l.quantity_ordered, data.lang))} ${escapeHtml(l.unit)}</td>
          <td class="num">${
            price !== null
              ? `${escapeHtml(formatMoney(price, l.currency, data.lang))} / ${escapeHtml(l.unit)}`
              : `<span class="muted">${escapeHtml(L.priceAtConfirmation)}</span>`
          }</td>
          <td class="num strong">${
            total !== null
              ? escapeHtml(formatMoney(total, l.currency, data.lang))
              : '<span class="muted">-</span>'
          }</td>
        </tr>
      `;
    })
    .join('');

  const createdDate = formatDate(data.createdAt, data.lang);
  const deliveryDate = data.deliveryDate ? formatDate(data.deliveryDate, data.lang) : '-';
  const itemsValue = L.itemsValue || String(data.lines.length);
  const showUnpriced = L.unpricedNote && priced.length < data.lines.length;

  return `<!DOCTYPE html>
<html lang="${escapeHtml(data.lang ?? 'en')}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #1A1916; background: #fff; padding: 32px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
  .brand { font-size: 22px; font-weight: 800; color: #0E8438; letter-spacing: -0.5px; }
  .brand small { display: block; font-size: 13px; font-weight: 600; color: #1A1916; letter-spacing: 0; margin-top: 2px; }
  .ref-block { text-align: right; }
  .ref-block .ref { font-size: 16px; font-weight: 700; color: #1A1916; }
  .ref-block .date { font-size: 12px; color: #4B5A52; margin-top: 2px; }
  .status-chip { display: inline-block; padding: 2px 10px; border-radius: 20px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; background: #E6F9F4; color: #0E6B2E; margin-top: 6px; }
  .meta-grid { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 24px; }
  .meta-cell { flex: 1 1 40%; background: #FAFAF8; border: 1px solid #EAE9E4; border-radius: 8px; padding: 12px; }
  .meta-cell .label { font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.8px; color: #4B5A52; margin-bottom: 4px; }
  .meta-cell .value { font-size: 14px; font-weight: 600; color: #1A1916; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  th { background: #0E8438; color: #fff; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; padding: 10px 8px; text-align: left; }
  th.num, td.num { text-align: right; }
  td { padding: 8px; font-size: 13px; border-bottom: 1px solid #EAE9E4; vertical-align: middle; }
  td.img { width: 56px; }
  td.name { font-weight: 600; }
  td.qty { white-space: nowrap; }
  td.strong { font-weight: 700; }
  tr { page-break-inside: avoid; }
  .thumb { width: 44px; height: 44px; border-radius: 8px; object-fit: cover; display: block; }
  .placeholder { background: #E6F9F4; color: #0E6B2E; font-weight: 700; font-size: 18px; text-align: center; line-height: 44px; }
  .muted { color: #4B5A52; font-weight: 400; }
  .total-row { display: flex; justify-content: space-between; align-items: center; padding: 14px 12px; background: #0E843815; border-radius: 8px; margin-top: 12px; }
  .total-label { font-size: 13px; font-weight: 600; color: #1A1916; }
  .total-value { font-size: 18px; font-weight: 800; color: #0E6B2E; }
  .note { font-size: 12px; color: #4B5A52; margin-top: 8px; }
  .notes-block { background: #FAFAF8; border: 1px solid #EAE9E4; border-radius: 8px; padding: 12px; margin-top: 16px; }
  .notes-block .label { font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.8px; color: #4B5A52; margin-bottom: 6px; }
  .footer { margin-top: 32px; padding-top: 16px; border-top: 1px solid #EAE9E4; display: flex; justify-content: space-between; align-items: center; }
  .footer .left { font-size: 11px; color: #4B5A52; }
  .footer .right { font-size: 11px; color: #0E6B2E; font-weight: 600; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">Food Bundles<small>${escapeHtml(L.title)}</small></div>
    </div>
    <div class="ref-block">
      ${data.reference ? `<div class="ref">${escapeHtml(data.reference)}</div>` : ''}
      <div class="date">${escapeHtml(createdDate)}</div>
      ${L.status ? `<div class="status-chip">${escapeHtml(L.status)}</div>` : ''}
    </div>
  </div>

  <div class="meta-grid">
    <div class="meta-cell">
      <div class="label">${escapeHtml(L.kitchen)}</div>
      <div class="value">${escapeHtml(data.kitchenName)}</div>
    </div>
    <div class="meta-cell">
      <div class="label">${escapeHtml(L.deliveryDate)}</div>
      <div class="value">${escapeHtml(deliveryDate)}</div>
    </div>
    <div class="meta-cell">
      <div class="label">${escapeHtml(L.items)}</div>
      <div class="value">${escapeHtml(itemsValue)}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        ${anyImage ? '<th></th>' : ''}
        <th>${escapeHtml(L.product)}</th>
        <th>${escapeHtml(L.quantity)}</th>
        <th class="num">${escapeHtml(L.unitPrice)}</th>
        <th class="num">${escapeHtml(L.total)}</th>
      </tr>
    </thead>
    <tbody>${lineRows}</tbody>
  </table>

  ${
    totals.length > 0
      ? `
  <div class="total-row">
    <span class="total-label">${escapeHtml(L.totalValue)}</span>
    <span class="total-value">${escapeHtml(formatMoneyList(totals, data.lang))}</span>
  </div>
  `
      : `
  <div class="total-row">
    <span class="total-label">${escapeHtml(L.totalValue)}</span>
    <span class="total-value">${escapeHtml(L.priceAtConfirmation)}</span>
  </div>
  `
  }
  ${showUnpriced ? `<div class="note">${escapeHtml(L.unpricedNote ?? '')}</div>` : ''}

  ${
    data.notes
      ? `
  <div class="notes-block">
    <div class="label">${escapeHtml(L.notes)}</div>
    <div>${escapeHtml(data.notes)}</div>
  </div>
  `
      : ''
  }

  <div class="footer">
    <div class="left">${escapeHtml(L.footer)}</div>
    <div class="right">food.rw</div>
  </div>
</body>
</html>`;
}

function initial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
