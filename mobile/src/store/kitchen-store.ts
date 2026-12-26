import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Kitchen } from '@/domain/models/kitchen';
import type { KitchenDto } from '@/api/kitchens-api';
import { registerAccountReset } from '@/lib/account-reset';
import { persistStorage } from '@/lib/persist-storage';

/** The spec's sample service hours, used when the server sends none. */
export const DEFAULT_OPENING_TIME = '11:00';
export const DEFAULT_CLOSING_TIME = '22:00';

function dtoToKitchen(dto: KitchenDto): Kitchen {
  return {
    id: dto.id,
    chefId: dto.chef_id,
    name: dto.name,
    address: dto.address ?? undefined,
    cuisineType: dto.location ?? undefined,
    seatingCapacity: undefined,
    isArchived: dto.status === 'archived',
    createdAt: dto.created_at,
    currency: dto.currency,
    timezone: dto.timezone,
    country: dto.country,
    catalogAvailable: dto.catalog_available,
    conversionEnabled: dto.conversion_enabled ?? false,
    openingTime: (dto.opening_time ?? DEFAULT_OPENING_TIME).slice(0, 5),
    closingTime: (dto.closing_time ?? DEFAULT_CLOSING_TIME).slice(0, 5),
    imageUrl: dto.image_url ?? null,
  };
}

interface KitchenState {
  kitchens: Kitchen[];
  activeKitchen: Kitchen | null;
  _hydrated: boolean;
  setKitchens: (dtos: KitchenDto[]) => void;
  /** Replace one kitchen with the server's latest copy (also the active one). */
  updateKitchen: (dto: KitchenDto) => void;
  setActiveKitchen: (kitchen: Kitchen) => void;
  setHydrated: () => void;
  /** Forget every kitchen (the chef signed out; security hardening S4). */
  clear: () => void;
}

export const useKitchenStore = create<KitchenState>()(
  persist(
    (set) => ({
      kitchens: [],
      activeKitchen: null,
      _hydrated: false,

      setKitchens: (dtos) => {
        const kitchens = dtos.map(dtoToKitchen);
        const active = kitchens.find((k) => !k.isArchived) ?? null;
        set((state) => ({
          kitchens,
          activeKitchen: state.activeKitchen
            ? (kitchens.find((k) => k.id === state.activeKitchen!.id) ?? active)
            : active,
        }));
      },

      updateKitchen: (dto) => {
        const updated = dtoToKitchen(dto);
        set((state) => ({
          kitchens: state.kitchens.map((k) => (k.id === updated.id ? updated : k)),
          activeKitchen: state.activeKitchen?.id === updated.id ? updated : state.activeKitchen,
        }));
      },

      setActiveKitchen: (kitchen) => set({ activeKitchen: kitchen }),

      setHydrated: () => set({ _hydrated: true }),

      clear: () => set({ kitchens: [], activeKitchen: null }),
    }),
    {
      name: 'fb.chef.kitchens',
      storage: createJSONStorage(() => persistStorage),
      onRehydrateStorage: () => (state) => {
        state?.setHydrated();
      },
      partialize: (state) => ({
        kitchens: state.kitchens,
        activeKitchen: state.activeKitchen,
      }),
    },
  ),
);

// The chef signed out: the next person never sees these kitchens (security hardening S4).
registerAccountReset(() => useKitchenStore.getState().clear());
