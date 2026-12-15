/**
 * Turning a requisition into a Food Bundles order (feedback round 2, Phase 4).
 *
 * The chef's catalogue has its own product ids, so each line is matched to a Food Bundles
 * product by name and unit. Only an unambiguous match is ordered; everything else (custom
 * items, unknown or ambiguous names, other units) is sent as free text in the order note
 * so nothing the chef asked for is dropped. Food Bundles has no product-request endpoint.
 */

export interface FbProductRef {
  id: string;
  productName: string;
  unit: string;
}

export interface PlanLine {
  key: string;
  name: string;
  unit: string;
  qty: number;
  /** A line the chef typed that is not in any catalogue. */
  custom?: boolean;
  note?: string | null;
}

export interface FbOrderPlan {
  /** Lines to put in the Food Bundles cart. */
  cart: { key: string; productId: string; quantity: number }[];
  /** Lines sent as free text in the order note. */
  freeText: PlanLine[];
}

const UNIT_ALIASES: Record<string, string> = {
  kg: 'kg',
  kgs: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  g: 'g',
  gram: 'g',
  grams: 'g',
  l: 'l',
  lt: 'l',
  ltr: 'l',
  litre: 'l',
  litres: 'l',
  liter: 'l',
  liters: 'l',
  ml: 'ml',
  pc: 'piece',
  pcs: 'piece',
  piece: 'piece',
  pieces: 'piece',
  unit: 'piece',
  units: 'piece',
};

/** Lower case, no accents, single spaces. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9()]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** The name without a trailing "(local name)": "Rice (Iresi)" → "rice". */
export function baseName(name: string): string {
  return normalizeName(name.replace(/\([^)]*\)/g, ' '))
    .replace(/[()]/g, '')
    .trim();
}

/** Canonical unit, or the normalised text when unknown. */
export function normalizeUnit(unit: string): string {
  const u = unit.trim().toLowerCase().replace(/\.$/, '');
  return UNIT_ALIASES[u] ?? u;
}

/**
 * The Food Bundles product for a line: the same unit and the same name (in full or
 * without the bracketed local name). Null when none or more than one product matches.
 */
export function matchFbProduct(
  line: Pick<PlanLine, 'name' | 'unit'>,
  products: readonly FbProductRef[],
): FbProductRef | null {
  const unit = normalizeUnit(line.unit);
  const names = new Set([normalizeName(line.name), baseName(line.name)]);
  const hits = products.filter(
    (p) =>
      normalizeUnit(p.unit) === unit &&
      (names.has(normalizeName(p.productName)) || names.has(baseName(p.productName))),
  );
  const unique = new Map(hits.map((p) => [p.id, p]));
  return unique.size === 1 ? [...unique.values()][0]! : null;
}

/** Split the lines into cart lines and free-text lines, given the products found per line. */
export function planFbOrder(
  lines: readonly PlanLine[],
  candidates: (line: PlanLine) => readonly FbProductRef[],
): FbOrderPlan {
  const plan: FbOrderPlan = { cart: [], freeText: [] };
  for (const line of lines) {
    if (!(line.qty > 0)) continue;
    const match = line.custom ? null : matchFbProduct(line, candidates(line));
    if (match) plan.cart.push({ key: line.key, productId: match.id, quantity: line.qty });
    else plan.freeText.push(line);
  }
  return plan;
}

/**
 * The order note: an optional header, then one line per free-text item
 * ("Lemongrass – 2 bunch (fresh, not dried)"). Empty string when there is nothing to add.
 */
export function freeTextNote(
  header: string,
  lines: readonly PlanLine[],
  formatQty: (n: number) => string,
): string {
  if (lines.length === 0) return '';
  const body = lines.map((l) => {
    const text = `${l.name} – ${formatQty(l.qty)} ${l.unit}`;
    return l.note ? `${text} (${l.note})` : text;
  });
  return [header, ...body].join('\n');
}
