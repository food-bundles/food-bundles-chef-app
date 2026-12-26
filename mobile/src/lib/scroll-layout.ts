/**
 * Layout maths for scrolling rows and screens (device bug B4: the Home pills and the end of Home).
 * Pure: no React Native imports, all values in points.
 */

/** Below this, a difference is rounding, not a hidden pill. */
const EDGE_TOLERANCE = 1;

/** Where a horizontal row is scrolled and how big it is. */
export interface RowScroll {
  /** Current horizontal offset of the row. */
  scrollX: number;
  /** Visible width of the row. */
  viewportWidth: number;
  /** Full width of the row's content, padding included. */
  contentWidth: number;
}

/** An item of a row: its left edge in the row's content, and its width. */
export interface RowItem {
  x: number;
  width: number;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** The furthest a row can scroll; 0 when everything fits or a size is unknown. */
export function maxScrollX(viewportWidth: number, contentWidth: number): number {
  const viewport = finiteOr(viewportWidth, 0);
  const content = finiteOr(contentWidth, 0);
  if (viewport <= 0 || content <= 0) return 0;
  return Math.max(0, content - viewport);
}

/**
 * The offset that shows `item` fully, with `peek` points on each side so the neighbouring item shows
 * there is more. It scrolls as little as possible: an item already in view keeps the row where it
 * is. An item wider than the row shows its start. Unknown sizes keep the current offset.
 */
export function scrollToShow(row: RowScroll, item: RowItem, peek = 0): number {
  const max = maxScrollX(row.viewportWidth, row.contentWidth);
  const current = clamp(finiteOr(row.scrollX, 0), 0, max);
  if (max === 0 || !Number.isFinite(item.x) || !(item.width > 0)) return current;
  const margin = Math.max(0, finiteOr(peek, 0));
  const start = item.x - margin;
  const end = item.x + item.width + margin;
  let target = current;
  if (end - start > row.viewportWidth || start < current) target = start;
  else if (end > current + row.viewportWidth) target = end - row.viewportWidth;
  return clamp(target, 0, max);
}

/** Which ends of a row hide more items; each of those ends gets a fade. */
export function edgeFades(row: RowScroll): { start: boolean; end: boolean } {
  const max = maxScrollX(row.viewportWidth, row.contentWidth);
  if (max <= EDGE_TOLERANCE) return { start: false, end: false };
  const x = clamp(finiteOr(row.scrollX, 0), 0, max);
  return { start: x > EDGE_TOLERANCE, end: x < max - EDGE_TOLERANCE };
}

/** Something floating over the bottom of a scrolling screen, such as the AI button. */
export interface FloatingOverlay {
  visible: boolean;
  /** Height of its top edge above the bottom of the scrolling area. */
  top: number;
}

/**
 * Space a scrolling screen leaves after its last item so that, once scrolled to the end, nothing
 * floating over its bottom covers that item: the highest visible overlay's top edge, plus `gap`.
 */
export function scrollEndPadding(overlays: readonly FloatingOverlay[], gap: number): number {
  const tops = overlays
    .filter((overlay) => overlay.visible && Number.isFinite(overlay.top) && overlay.top > 0)
    .map((overlay) => overlay.top);
  const highest = tops.length > 0 ? Math.max(...tops) : 0;
  return highest + Math.max(0, finiteOr(gap, 0));
}
