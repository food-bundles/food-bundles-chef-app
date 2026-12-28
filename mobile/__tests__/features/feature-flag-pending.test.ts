import { pendingChanges } from '@/features/kitchens/useFeatureFlags';
import type { KitchenFeaturesDto } from '@/api/kitchens-api';

const flags = (over: Partial<KitchenFeaturesDto> = {}): KitchenFeaturesDto => ({
  stock: true,
  requisition: true,
  commands: false,
  menu: false,
  receiving: false,
  assistant: true,
  selling_prices: false,
  ...over,
});

describe('pendingChanges (UI feedback, 28 Dec: a switch flipped back)', () => {
  it('keeps a later toggle that is still waiting when an earlier answer arrives', () => {
    const shown = flags({ commands: true, menu: true });
    const saved = flags({ commands: true });
    expect(pendingChanges(shown, saved, { commands: true })).toEqual({ menu: true });
  });

  it('takes the server answer for the toggle that was sent', () => {
    const shown = flags({ menu: true });
    const saved = flags({ menu: false });
    expect(pendingChanges(shown, saved, { menu: true })).toEqual({});
  });
});
