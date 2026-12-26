/**
 * Device bug B4: the Home pill row keeps the selected pill in view and fades out where more pills
 * hide; the end of Home scrolls past the AI button.
 */
import {
  edgeFades,
  maxScrollX,
  scrollEndPadding,
  scrollToShow,
  type RowItem,
} from '@/lib/scroll-layout';

const INSET = 16; // Home's side padding: the row bleeds to the screen edges
const GAP = 8; // space between pills
const PEEK = 32; // the next pill stays partly visible
const NARROW_PHONE = 320;
const COMMON_PHONE = 360;

/** Pill widths at normal text: Stock, Requisition + "Now", Commands, Receive, Menu. */
const PILLS = [77, 171, 122, 104, 86];
/** The same pills with the largest system text (about 1.6 times wider). */
const LARGE_TEXT = PILLS.map((width) => Math.round(width * 1.6));

function layoutRow(widths: readonly number[]): { items: RowItem[]; contentWidth: number } {
  const items: RowItem[] = [];
  let x = INSET;
  widths.forEach((width, index) => {
    items.push({ x, width });
    x += width + (index < widths.length - 1 ? GAP : 0);
  });
  return { items, contentWidth: x + INSET };
}

/** The pill at `index`; fails the test when the row is shorter. */
function pill(items: readonly RowItem[], index: number): RowItem {
  const item = items[index];
  if (!item) throw new Error(`the row has no pill ${index}`);
  return item;
}

function fullyVisible(item: RowItem, scrollX: number, viewportWidth: number): boolean {
  return item.x >= scrollX - 0.5 && item.x + item.width <= scrollX + viewportWidth + 0.5;
}

/** Selects every pill in turn, as a chef tapping along the row, and checks each one shows. */
function selectEach(widths: readonly number[], viewportWidth: number): number[] {
  const { items, contentWidth } = layoutRow(widths);
  let scrollX = 0;
  return items.map((item) => {
    scrollX = scrollToShow({ scrollX, viewportWidth, contentWidth }, item, PEEK);
    expect(fullyVisible(item, scrollX, viewportWidth)).toBe(true);
    return scrollX;
  });
}

describe('scrollToShow (Home pills)', () => {
  it('2 features that fit: never scrolls, no fade', () => {
    const { items, contentWidth } = layoutRow(PILLS.slice(0, 2));
    expect(contentWidth).toBeLessThanOrEqual(NARROW_PHONE);
    expect(maxScrollX(NARROW_PHONE, contentWidth)).toBe(0);
    for (const item of items) {
      expect(
        scrollToShow({ scrollX: 0, viewportWidth: NARROW_PHONE, contentWidth }, item, PEEK),
      ).toBe(0);
    }
    expect(edgeFades({ scrollX: 0, viewportWidth: NARROW_PHONE, contentWidth })).toEqual({
      start: false,
      end: false,
    });
  });

  it('3 features on a narrow phone: the selected last pill is scrolled fully into view', () => {
    const { items, contentWidth } = layoutRow(PILLS.slice(0, 3));
    const viewportWidth = NARROW_PHONE;
    // At rest the third pill is cut (the device screenshot).
    expect(fullyVisible(pill(items, 2), 0, viewportWidth)).toBe(false);
    const x = scrollToShow({ scrollX: 0, viewportWidth, contentWidth }, pill(items, 2), PEEK);
    expect(fullyVisible(pill(items, 2), x, viewportWidth)).toBe(true);
    expect(x).toBe(maxScrollX(viewportWidth, contentWidth));
    // Back to the first pill: the row returns to its start.
    expect(scrollToShow({ scrollX: x, viewportWidth, contentWidth }, pill(items, 0), PEEK)).toBe(0);
  });

  it('every pill can be selected and seen: 3 and 5 features, narrow and common phones', () => {
    for (const count of [3, 5]) {
      for (const viewportWidth of [NARROW_PHONE, COMMON_PHONE]) {
        selectEach(PILLS.slice(0, count), viewportWidth);
      }
    }
  });

  it('every pill can be selected and seen with the largest system text', () => {
    for (const count of [2, 3, 5]) {
      selectEach(LARGE_TEXT.slice(0, count), NARROW_PHONE);
    }
  });

  it('leaves the row where it is when the selected pill is already in view', () => {
    const { items, contentWidth } = layoutRow(PILLS);
    const row = { scrollX: 40, viewportWidth: COMMON_PHONE, contentWidth };
    expect(scrollToShow(row, pill(items, 1), PEEK)).toBe(40);
  });

  it('shows the next pill peeking after the selected one when there is room', () => {
    const { items, contentWidth } = layoutRow(PILLS);
    const x = scrollToShow(
      { scrollX: 0, viewportWidth: COMMON_PHONE, contentWidth },
      pill(items, 2),
      PEEK,
    );
    const selectedEnd = pill(items, 2).x + pill(items, 2).width;
    expect(selectedEnd + PEEK).toBeLessThanOrEqual(x + COMMON_PHONE + 0.5);
  });

  it('a pill wider than the row shows its start', () => {
    const { items, contentWidth } = layoutRow([80, 400, 80]);
    const x = scrollToShow(
      { scrollX: 0, viewportWidth: NARROW_PHONE, contentWidth },
      pill(items, 1),
      PEEK,
    );
    expect(x).toBe(pill(items, 1).x - PEEK);
  });

  it('unknown sizes keep the current offset', () => {
    const item = { x: 300, width: 100 };
    expect(scrollToShow({ scrollX: 0, viewportWidth: 0, contentWidth: 500 }, item)).toBe(0);
    // A broken offset counts as the start of the row.
    expect(scrollToShow({ scrollX: Number.NaN, viewportWidth: 320, contentWidth: 500 }, item)).toBe(
      80,
    );
    expect(
      scrollToShow({ scrollX: 50, viewportWidth: 320, contentWidth: 500 }, { x: 10, width: NaN }),
    ).toBe(50);
  });
});

describe('edgeFades (Home pills)', () => {
  const { contentWidth } = layoutRow(PILLS);
  const max = maxScrollX(COMMON_PHONE, contentWidth);

  it('fades only the end at the start of the row', () => {
    expect(edgeFades({ scrollX: 0, viewportWidth: COMMON_PHONE, contentWidth })).toEqual({
      start: false,
      end: true,
    });
  });

  it('fades both ends in the middle', () => {
    expect(edgeFades({ scrollX: max / 2, viewportWidth: COMMON_PHONE, contentWidth })).toEqual({
      start: true,
      end: true,
    });
  });

  it('fades only the start at the end of the row, rounding included', () => {
    expect(edgeFades({ scrollX: max - 0.4, viewportWidth: COMMON_PHONE, contentWidth })).toEqual({
      start: true,
      end: false,
    });
  });

  it('no fade before the row is measured', () => {
    expect(edgeFades({ scrollX: 0, viewportWidth: 0, contentWidth: 0 })).toEqual({
      start: false,
      end: false,
    });
  });
});

describe('scrollEndPadding (end of Home)', () => {
  const FAB_TOP = 72; // 16 pt above the bottom bar + 56 pt button

  it('the last card ends above the AI button once scrolled to the end', () => {
    // Home: 48 pt between the last card and the top of the button.
    const padding = scrollEndPadding([{ visible: true, top: FAB_TOP }], 48);
    expect(padding).toBe(120);
    expect(padding).toBeGreaterThan(FAB_TOP);
  });

  it('only the gap when nothing floats over the screen', () => {
    expect(scrollEndPadding([{ visible: false, top: FAB_TOP }], 48)).toBe(48);
    expect(scrollEndPadding([], 48)).toBe(48);
  });

  it('uses the highest visible overlay and ignores broken values', () => {
    expect(
      scrollEndPadding(
        [
          { visible: true, top: 40 },
          { visible: true, top: FAB_TOP },
          { visible: true, top: Number.NaN },
          { visible: false, top: 500 },
        ],
        24,
      ),
    ).toBe(96);
    expect(scrollEndPadding([{ visible: true, top: FAB_TOP }], -10)).toBe(FAB_TOP);
  });
});
