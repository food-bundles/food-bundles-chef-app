/**
 * Tomorrow's requisition being edited (spec 11) and sent (spec 12). The suggestion comes from
 * the server; the chef's edits live here until the requisition is saved.
 *
 * Persisted so quantities survive app restart.
 */
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { registerAccountReset } from '@/lib/account-reset';
import { persistStorage } from '@/lib/persist-storage';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';
import { getSuggestedRequisition, type RequisitionDto } from '@/api/purchasing-api';
import type { ReqLine } from '@/domain/calculations/requisition';
import type { SavedRequisition } from '@/domain/calculations/requisition-save';
import type { IngredientDto } from '@/api/ingredients-api';
import type { CatalogProductDto } from '@/api/catalog-api';
import { useCatalog } from './useCatalog';

export interface DraftReqLine extends ReqLine {
  ingredientId: string | null;
  catalogProductId: string | null;
  packSize: number;
  left: number | null;
  need: number | null;
  fbPrice: boolean;
  /** Food Bundles product id when picked from the Food Bundles products (round 3, R4). */
  fbProductId?: string | null;
  /** Typed by the chef: not in any catalogue (sent as free text). Older drafts omit it. */
  custom?: boolean;
  /** Optional note for the supplier (custom items). */
  note?: string | null;
  /** Optional market price per unit the chef typed, for comparison only. */
  marketPrice?: number | null;
  /** Product photo (Food Bundles product); catalogue lines use the catalogue photo. */
  imageUrl?: string | null;
}

interface DraftState {
  /** Kitchen + date the draft belongs to (a new day or kitchen starts a new draft). */
  key: string;
  lines: DraftReqLine[];
  /** The requisition saved on the chef backend for this draft (shared or ordered), if any. */
  saved: SavedRequisition | null;
  setSaved: (saved: SavedRequisition | null) => void;
  init: (key: string, lines: DraftReqLine[]) => void;
  setQty: (lineKey: string, qty: number) => void;
  add: (line: DraftReqLine) => void;
  remove: (lineKey: string) => void;
  setMarketPrice: (lineKey: string, price: number | null) => void;
  setNote: (lineKey: string, note: string) => void;
  clear: () => void;
}

export const useRequisitionDraft = create<DraftState>()(
  persist(
    (set) => ({
      key: '',
      lines: [],
      saved: null,
      setSaved: (saved) => set({ saved }),
      // Food Bundles products added before the draft was set up (Products tab) are kept.
      init: (key, lines) =>
        set((s) => {
          if (s.key === key) return s;
          const early = s.key === '' ? s.lines.filter((l) => isFbProductLine(l)) : [];
          const keys = new Set(lines.map((l) => l.key));
          return { key, lines: [...lines, ...early.filter((l) => !keys.has(l.key))], saved: null };
        }),
      setQty: (lineKey, qty) =>
        set((s) => ({ lines: s.lines.map((l) => (l.key === lineKey ? { ...l, qty } : l)) })),
      add: (line) => set((s) => ({ lines: [...s.lines, line] })),
      remove: (lineKey) => set((s) => ({ lines: s.lines.filter((l) => l.key !== lineKey) })),
      setMarketPrice: (lineKey, price) =>
        set((s) => ({
          lines: s.lines.map((l) => (l.key === lineKey ? { ...l, marketPrice: price } : l)),
        })),
      setNote: (lineKey, note) =>
        set((s) => ({
          lines: s.lines.map((l) => (l.key === lineKey ? { ...l, note: note || null } : l)),
        })),
      clear: () => set({ key: '', lines: [], saved: null }),
    }),
    {
      name: 'requisition-draft-storage',
      storage: createJSONStorage(() => persistStorage),
    },
  ),
);

/** A line picked from the Food Bundles products. */
export function isFbProductLine(line: DraftReqLine): boolean {
  return Boolean(line.fbProductId) || line.key.startsWith('fb:');
}

/** The draft line for a Food Bundles product (1 unit, its price for this account). */
export function fbProductLine(p: {
  productId: string;
  name: string;
  unit: string;
  pricePerUnit: number | null;
  imageUrl: string | null;
  currency: string;
}): DraftReqLine {
  return {
    key: `fb:${p.productId}`,
    ingredientId: null,
    catalogProductId: null,
    fbProductId: p.productId,
    name: p.name,
    unit: p.unit,
    qty: 1,
    pricePerUnit: p.pricePerUnit,
    currency: p.pricePerUnit !== null ? p.currency : null,
    imageUrl: p.imageUrl,
    packSize: 1,
    left: null,
    need: null,
    fbPrice: p.pricePerUnit !== null,
    custom: false,
  };
}

/**
 * Add a Food Bundles product to the draft, or one more unit when it is already there (Products
 * tab and the suggestions on the requisition).
 */
export function addFbProductToDraft(line: DraftReqLine): void {
  const state = useRequisitionDraft.getState();
  const existing = state.lines.find((l) => l.key === line.key);
  if (existing) state.setQty(line.key, existing.qty + 1);
  else state.add(line);
}

// The chef signed out: the next person never sees this draft (security hardening S4).
registerAccountReset(() => useRequisitionDraft.getState().clear());

/** Draft lines from the server suggestion. */
export function draftFromSuggestion(dto: RequisitionDto): DraftReqLine[] {
  return dto.lines.map((l) => ({
    key: l.ingredient_id,
    ingredientId: l.ingredient_id,
    catalogProductId: l.catalog_product_id,
    name: l.name,
    unit: l.unit,
    qty: Number(l.suggested_qty),
    pricePerUnit: l.price_per_unit !== null ? Number(l.price_per_unit) : null,
    currency: l.currency,
    packSize: Number(l.pack_size) || 1,
    left: Number(l.left),
    need: Number(l.need),
    fbPrice: l.fb_price,
  }));
}

/**
 * A line for an ingredient the chef asked for from Stock ("Request"): one Food Bundles
 * pack, priced from its catalogue product when it has one in the kitchen currency.
 */
export function draftLineFromIngredient(
  ingredient: IngredientDto,
  catalog: readonly CatalogProductDto[],
): DraftReqLine {
  const pack = Number(ingredient.selling_unit_size) || 1;
  const product = ingredient.catalog_product_id
    ? catalog.find((p) => p.id === ingredient.catalog_product_id)
    : undefined;
  const money = product?.reference_price_money ?? null;
  return {
    key: ingredient.id,
    ingredientId: ingredient.id,
    catalogProductId: product?.id ?? null,
    name: ingredient.name,
    unit: ingredient.unit,
    qty: pack,
    pricePerUnit: money ? Number(money.amount) : null,
    currency: money?.currency ?? null,
    packSize: pack,
    left: null,
    need: null,
    fbPrice: money !== null,
  };
}

export type RequestResult = 'added' | 'already' | 'unavailable';

/**
 * "Request" from Stock: put an ingredient on tomorrow's requisition in one tap. The draft
 * for today is prepared from the suggestion first (same as opening the Requisition tab),
 * so the request is never lost when the draft starts fresh. 'unavailable' when the
 * suggestion cannot be loaded (e.g. offline before it was ever fetched).
 */
export function useRequestIngredient() {
  const kitchenId = useKitchenStore((s) => s.activeKitchen?.id ?? '');
  const suggestion = useSuggestedRequisition();
  const catalog = useCatalog();
  return async (ingredient: IngredientDto): Promise<RequestResult> => {
    const data = suggestion.data ?? (await suggestion.refetch()).data;
    if (!data || !kitchenId) return 'unavailable';
    const draft = useRequisitionDraft.getState();
    draft.init(`${kitchenId}:${data.for_date}`, draftFromSuggestion(data));
    const onList = useRequisitionDraft
      .getState()
      .lines.some((l) => l.ingredientId === ingredient.id && l.qty > 0);
    if (onList) return 'already';
    draft.add(draftLineFromIngredient(ingredient, catalog.data ?? []));
    return 'added';
  };
}

/** Tomorrow's suggested requisition from the server. */
export function useSuggestedRequisition() {
  const chefId = useSessionStore((s) => s.chef?.id ?? '');
  const kitchenId = useKitchenStore((s) => s.activeKitchen?.id ?? '');
  return useQuery({
    queryKey: ['purchasing', 'requisition', chefId, kitchenId],
    queryFn: () => getSuggestedRequisition(kitchenId),
    enabled: Boolean(chefId && kitchenId),
    staleTime: 60_000,
  });
}
