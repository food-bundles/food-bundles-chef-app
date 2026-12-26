/**
 * Persisted draft for kitchen creation form.
 * Survives leaving the screen or app restart.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { registerAccountReset } from '@/lib/account-reset';
import { persistStorage } from '@/lib/persist-storage';

export interface KitchenDraft {
  name: string;
  address: string;
  cuisineType: string;
  seatingCapacity: string;
  country: string;
  currency: string;
  timezone: string;
  openingTime: string;
  closingTime: string;
  photoUri: string | null;
}

interface KitchenDraftStore {
  draft: KitchenDraft | null;
  saveDraft: (draft: Partial<KitchenDraft>) => void;
  clearDraft: () => void;
}

const DEFAULT_DRAFT: KitchenDraft = {
  name: '',
  address: '',
  cuisineType: '',
  seatingCapacity: '',
  country: 'RW',
  currency: 'RWF',
  timezone: 'Africa/Kigali',
  openingTime: '11:00',
  closingTime: '22:00',
  photoUri: null,
};

export const useKitchenDraftStore = create<KitchenDraftStore>()(
  persist(
    (set) => ({
      draft: null,
      saveDraft: (partial) =>
        set((state) => ({
          draft: { ...(state.draft ?? DEFAULT_DRAFT), ...partial },
        })),
      clearDraft: () => set({ draft: null }),
    }),
    {
      name: 'kitchen-draft-storage',
      storage: createJSONStorage(() => persistStorage),
    }
  )
);

// The chef signed out: the next person never sees this draft (security hardening S4).
registerAccountReset(() => useKitchenDraftStore.getState().clearDraft());
