import { fbOrderingAvailable } from '@/features/food-bundles/fb-availability';

describe('fbOrderingAvailable (S2.3)', () => {
  it('needs both a Food Bundles address in the build and the server switch on', () => {
    expect(fbOrderingAvailable(true, true)).toBe(true);
    expect(fbOrderingAvailable(true, false)).toBe(false);
    expect(fbOrderingAvailable(false, true)).toBe(false);
    expect(fbOrderingAvailable(false, false)).toBe(false);
  });
});
