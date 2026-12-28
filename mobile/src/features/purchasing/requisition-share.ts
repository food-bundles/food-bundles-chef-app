/**
 * Save and share tomorrow's requisition (device test, session 7).
 *
 * - `useSaveRequisition`: saves the draft on the chef backend once per content and route (a
 *   changed draft replaces the earlier one), so the chef can find it in My requisitions and
 *   tomorrow's Receive is pre-filled (spec 12).
 * - `useShareRequisitionPdf`: a PDF with product photos, quantities and prices, opened in the
 *   system share sheet (WhatsApp, email, Files…). The requisition is saved first.
 */
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { cancelOrder, createOrder, linkExternalOrder } from '@/api/orders-api';
import { queryKeys } from '@/api/query-keys';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';
import { newRequestId } from '@/features/ai/ai-client';
import {
  draftSignature,
  orderLinesFromDraft,
  saveAction,
  type RequisitionRoute,
} from '@/domain/calculations/requisition-save';
import { buildRequisitionHtml, type RequisitionPdfLabels } from '@/lib/pdf-requisition';
import { embedPdfImages } from '@/lib/pdf-images';
import { sharePdf } from '@/lib/share-pdf';
import { formatDayShort } from '@/lib/format';
import {
  useRequisitionDraft,
  useSuggestedRequisition,
  type DraftReqLine,
} from './requisition-draft';
import { useCatalog } from './useCatalog';

/** The current time (outside components, so renders stay pure). */
function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Longest wait for saving the requisition before the PDF is made anyway (UI feedback, 28 Dec:
 * "Preparing the PDF…" stayed on screen while a slow server answered). The save carries on.
 */
export const PDF_SAVE_WAIT_MS = 8000;

/** Resolves to the promise's value, or rejects once `ms` have passed. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error('save failed'));
      },
    );
  });
}

export interface SaveOptions {
  deliveryDate: string | null;
  notes: string | null;
  idempotencyKey?: string;
}

/** Saves the current draft (or reuses the saved one); resolves to the chef backend order id. */
export function useSaveRequisition() {
  const kitchen = useKitchenStore((s) => s.activeKitchen);
  const chefId = useSessionStore((s) => s.chef?.id ?? '');
  const qc = useQueryClient();

  return async (route: RequisitionRoute, opts: SaveOptions): Promise<string> => {
    if (!kitchen) throw new Error('No active kitchen');
    const draft = useRequisitionDraft.getState();
    const lines = draft.lines.filter((l) => l.qty > 0);
    const signature = draftSignature(lines);
    const action = saveAction(draft.saved, signature, route);
    if (action.kind === 'reuse') return action.orderId;

    const created = await createOrder(
      kitchen.id,
      {
        delivery_date: opts.deliveryDate,
        route,
        notes: opts.notes,
        lines: orderLinesFromDraft(lines, kitchen.currency),
      },
      { idempotencyKey: opts.idempotencyKey ?? newRequestId() },
    );
    if (action.replaceOrderId) {
      // The earlier save of this draft is out of date. It may already be cancelled or on its
      // way (409): then it stays as it is and the chef sees both in My requisitions.
      await cancelOrder(kitchen.id, action.replaceOrderId).catch(() => undefined);
    }
    useRequisitionDraft.getState().setSaved({ orderId: created.id, signature, route });
    void qc.invalidateQueries({ queryKey: queryKeys.orders.list(chefId, kitchen.id) });
    return created.id;
  };
}

/**
 * Links a saved requisition to the Food Bundles order placed for it. Resolves to false when
 * the link could not be saved (the requisition then shows without its Food Bundles status).
 */
export async function linkRequisitionToFbOrder(
  kitchenId: string,
  orderId: string,
  fbOrderId: string,
): Promise<boolean> {
  try {
    await linkExternalOrder(kitchenId, orderId, fbOrderId);
    return true;
  } catch {
    try {
      await linkExternalOrder(kitchenId, orderId, fbOrderId);
      return true;
    } catch {
      return false;
    }
  }
}

/** Every word of the PDF, translated. */
export function requisitionPdfLabels(
  t: TFunction,
  lang: string,
  count: number,
  unpriced: number,
  status: string,
): Partial<RequisitionPdfLabels> {
  const today = nowIso().slice(0, 10);
  return {
    title: t('reqPdf.title'),
    kitchen: t('reqPdf.kitchen'),
    deliveryDate: t('reqPdf.deliveryDate'),
    reference: t('reqPdf.reference'),
    items: t('reqPdf.items'),
    itemsValue: t('reqPdf.itemsValue', { count }),
    product: t('reqPdf.product'),
    quantity: t('reqPdf.quantity'),
    unitPrice: t('reqPdf.unitPrice'),
    total: t('reqPdf.total'),
    totalValue: t('reqPdf.totalValue'),
    notes: t('reqPdf.notes'),
    priceAtConfirmation: t('req.priceAtConfirmation'),
    unpricedNote: unpriced > 0 ? t('reqPdf.unpricedNote', { count: unpriced }) : null,
    status,
    // The date only: no "Made with Food Bundles Chef" note (UI feedback, 28 Dec).
    footer: formatDayShort(today, lang),
  };
}

/** Photo of each line: its own (Food Bundles product) or its catalogue product's. */
export function lineImageUrls(
  lines: readonly Pick<DraftReqLine, 'imageUrl' | 'catalogProductId'>[],
  catalogImages: ReadonlyMap<string, string>,
): (string | null)[] {
  return lines.map(
    (l) =>
      l.imageUrl ?? (l.catalogProductId ? (catalogImages.get(l.catalogProductId) ?? null) : null),
  );
}

export type ShareOutcome = 'saved' | 'not_saved';

/** "Share as PDF" on the Requisition tab. */
export function useShareRequisitionPdf() {
  const { t, i18n } = useTranslation();
  const kitchen = useKitchenStore((s) => s.activeKitchen);
  const suggestion = useSuggestedRequisition();
  const catalog = useCatalog();
  const save = useSaveRequisition();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const share = async (): Promise<ShareOutcome | null> => {
    if (busyRef.current || !kitchen) return null;
    const lines = useRequisitionDraft.getState().lines.filter((l) => l.qty > 0);
    if (lines.length === 0) return null;
    busyRef.current = true;
    setBusy(true);
    try {
      const forDate = suggestion.data?.for_date ?? null;
      let outcome: ShareOutcome = 'saved';
      try {
        await withTimeout(
          save('whatsapp', { deliveryDate: forDate, notes: t('reqPdf.savedNote') }),
          PDF_SAVE_WAIT_MS,
        );
      } catch {
        // Offline or the server refused: the PDF is still shared; the chef is told it was
        // not saved and can share again once online.
        outcome = 'not_saved';
      }
      const catalogImages = new Map(
        (catalog.data ?? [])
          .filter((p): p is typeof p & { image_url: string } => Boolean(p.image_url))
          .map((p) => [p.id, p.image_url]),
      );
      const images = await embedPdfImages(lineImageUrls(lines, catalogImages));
      const unpriced = lines.filter((l) => l.pricePerUnit === null).length;
      const createdAt = nowIso();
      const build = (withImages: boolean) =>
        buildRequisitionHtml({
          reference: null,
          createdAt,
          deliveryDate: forDate,
          notes: null,
          kitchenName: kitchen.name,
          lang: i18n.language,
          lines: lines.map((l, i) => ({
            product_name: l.note ? `${l.name} (${l.note})` : l.name,
            unit: l.unit,
            quantity_ordered: String(l.qty),
            unit_price: l.pricePerUnit !== null ? String(l.pricePerUnit) : '',
            currency: l.currency ?? kitchen.currency,
            image: withImages ? (images[i] ?? null) : null,
          })),
          labels: requisitionPdfLabels(t, i18n.language, lines.length, unpriced, ''),
        });
      await sharePdf(
        build(true),
        forDate
          ? t('reqPdf.dialogTitle', { date: formatDayShort(forDate, i18n.language) })
          : t('reqPdf.title'),
        t,
        build(false),
      );
      return outcome;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return { share, busy };
}
