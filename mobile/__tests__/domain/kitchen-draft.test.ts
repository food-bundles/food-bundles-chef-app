import { describe, it, expect } from '@jest/globals';
import {
  restoreKitchenDraft,
  timeSlots,
  type KitchenFormValues,
} from '@/features/kitchens/kitchen-schema';

const defaults: KitchenFormValues = {
  name: '',
  cuisineType: '',
  address: '',
  seatingCapacity: '',
  country: 'RW',
  currency: 'RWF',
  timezone: 'Africa/Kigali',
  openingTime: '11:00',
  closingTime: '22:00',
};

describe('restoreKitchenDraft (round 3: "Opens at" came back empty)', () => {
  it('no draft: the defaults, with both times filled', () => {
    expect(restoreKitchenDraft(null, defaults)).toEqual(defaults);
  });

  it('a cleared opening time falls back to the default instead of failing validation', () => {
    const restored = restoreKitchenDraft({ ...defaults, name: 'FB', openingTime: '' }, defaults);
    expect(restored.openingTime).toBe('11:00');
    expect(restored.name).toBe('FB');
  });

  it('a half-typed time ("1") falls back to the default', () => {
    expect(restoreKitchenDraft({ closingTime: '1' }, defaults).closingTime).toBe('22:00');
  });

  it('a draft saved before times existed (fields missing) still gets the defaults', () => {
    const restored = restoreKitchenDraft({ name: 'Old draft' }, defaults);
    expect(restored.openingTime).toBe('11:00');
    expect(restored.closingTime).toBe('22:00');
    expect(restored.country).toBe('RW');
  });

  it('keeps valid times and text the chef entered', () => {
    const restored = restoreKitchenDraft(
      { name: 'FB', cuisineType: 'Kigali', openingTime: '07:30', closingTime: '21:15' },
      defaults,
    );
    expect(restored).toMatchObject({
      name: 'FB',
      cuisineType: 'Kigali',
      openingTime: '07:30',
      closingTime: '21:15',
    });
  });

  it('a blank currency or country does not replace the default', () => {
    const restored = restoreKitchenDraft({ currency: ' ', country: '' }, defaults);
    expect(restored.currency).toBe('RWF');
    expect(restored.country).toBe('RW');
  });
});

describe('timeSlots', () => {
  it('every 15 minutes: 96 slots from 00:00 to 23:45', () => {
    const slots = timeSlots(15);
    expect(slots).toHaveLength(96);
    expect(slots[0]).toBe('00:00');
    expect(slots[44]).toBe('11:00');
    expect(slots[95]).toBe('23:45');
  });

  it('keeps a saved off-grid time, in order', () => {
    const slots = timeSlots(15, '07:10');
    expect(slots).toHaveLength(97);
    expect(slots.indexOf('07:10')).toBe(slots.indexOf('07:00') + 1);
  });

  it('ignores an invalid current value', () => {
    expect(timeSlots(15, '25:00')).toHaveLength(96);
  });
});
