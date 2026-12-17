import {
  requisitionRouteKey,
  requisitionStatusKey,
  requisitionStatusTone,
  sortNewestFirst,
} from './requisition-list';

describe('requisitionRouteKey', () => {
  it('names each route and falls back for old requisitions', () => {
    expect(requisitionRouteKey('whatsapp')).toBe('reqList.route.shared');
    expect(requisitionRouteKey('pay')).toBe('reqList.route.pay');
    expect(requisitionRouteKey('restaurant')).toBe('reqList.route.restaurant');
    expect(requisitionRouteKey(null)).toBe('reqList.route.other');
    expect(requisitionRouteKey('fax')).toBe('reqList.route.other');
  });
});

describe('requisitionStatusKey', () => {
  it('shows confirmed and submitted as waiting for delivery', () => {
    expect(requisitionStatusKey('confirmed')).toBe('reqList.status.waiting');
    expect(requisitionStatusKey('submitted')).toBe('reqList.status.waiting');
  });

  it('maps the other statuses and unknown ones', () => {
    expect(requisitionStatusKey('delivered')).toBe('reqList.status.delivered');
    expect(requisitionStatusKey('out_for_delivery')).toBe('reqList.status.out_for_delivery');
    expect(requisitionStatusKey('cancelled')).toBe('reqList.status.cancelled');
    expect(requisitionStatusKey('weird')).toBe('reqList.status.unknown');
  });
});

describe('requisitionStatusTone', () => {
  it('is good when delivered, muted when cancelled, info otherwise', () => {
    expect(requisitionStatusTone('delivered')).toBe('good');
    expect(requisitionStatusTone('cancelled')).toBe('muted');
    expect(requisitionStatusTone('confirmed')).toBe('info');
  });
});

describe('sortNewestFirst', () => {
  it('orders by creation time, newest first, bad dates last', () => {
    const out = sortNewestFirst([
      { id: 'a', created_at: '2026-12-01T08:00:00Z' },
      { id: 'b', created_at: 'not a date' },
      { id: 'c', created_at: '2026-12-03T08:00:00Z' },
    ]);
    expect(out.map((o) => o.id)).toEqual(['c', 'a', 'b']);
  });
});
