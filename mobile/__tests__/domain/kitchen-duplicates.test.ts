import { describe, it, expect } from '@jest/globals';
import { duplicateKitchenIds } from '@/domain/rules/kitchen-duplicates';

describe('duplicateKitchenIds', () => {
  it('flags the later "Test / Kigali", never the first one', () => {
    const ids = duplicateKitchenIds([
      { id: 'a', name: 'Test', cuisineType: 'Kigali' },
      { id: 'b', name: 'Test', cuisineType: 'Kigali' },
      { id: 'c', name: 'FB', cuisineType: 'Kigali' },
      { id: 'd', name: 'Fb', cuisineType: 'Bhj' },
    ]);
    expect([...ids]).toEqual(['b']);
  });

  it('ignores case and extra spaces', () => {
    const ids = duplicateKitchenIds([
      { id: 'a', name: 'Chez  Ana', cuisineType: 'Kigali' },
      { id: 'b', name: ' chez ana', cuisineType: 'KIGALI ' },
    ]);
    expect(ids.has('b')).toBe(true);
  });

  it('same name in another city is not a duplicate', () => {
    expect(
      duplicateKitchenIds([
        { id: 'a', name: 'FB', cuisineType: 'Kigali' },
        { id: 'b', name: 'FB', cuisineType: 'Musanze' },
      ]).size,
    ).toBe(0);
  });

  it('no kitchens, no duplicates', () => {
    expect(duplicateKitchenIds([]).size).toBe(0);
  });
});
