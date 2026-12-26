import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { CommandType, OtherItemDraft, StaffRole } from '@/domain/rules/commands';
import type { StockLineDraft } from '@/domain/rules/command-stock-lines';
import { persistStorage } from '@/lib/persist-storage';

export interface CommandDraftRecorder {
  staffId: string | null;
  name: string;
  role: StaffRole;
}

export interface CommandDraft {
  kitchenId: string;
  serviceDate: string;
  qty: Record<string, number>;
  /** "Other item" lines (round 3); older drafts have none. */
  others?: OtherItemDraft[];
  /** "From stock" lines (device bug B3); older drafts have none. */
  fromStock?: StockLineDraft[];
  type: CommandType;
  table: string;
  recorder: CommandDraftRecorder;
  createdAt: number;
}

interface CommandDraftState {
  draft: CommandDraft | null;

  /**
   * Save command draft (overwrites existing).
   */
  saveDraft(draft: CommandDraft): void;

  /**
   * Load draft for specific kitchen and service date.
   * Returns draft if it matches, null otherwise.
   */
  getDraft(kitchenId: string, serviceDate: string): CommandDraft | null;

  /**
   * Clear draft after successful save or cancellation.
   */
  clearDraft(): void;

  /**
   * Clear all drafts (called on sign-out).
   */
  clearAll(): void;
}

export const useCommandDraftStore = create<CommandDraftState>()(
  persist(
    (set, get) => ({
      draft: null,

      saveDraft(draft) {
        set({ draft: { ...draft, createdAt: Date.now() } });
      },

      getDraft(kitchenId, serviceDate) {
        const { draft } = get();
        if (!draft) return null;
        if (draft.kitchenId !== kitchenId || draft.serviceDate !== serviceDate) {
          // Draft is for different kitchen or day — ignore it
          return null;
        }
        return draft;
      },

      clearDraft() {
        set({ draft: null });
      },

      clearAll() {
        set({ draft: null });
      },
    }),
    {
      name: 'fb.chef.command-draft',
      storage: createJSONStorage(() => persistStorage),
    },
  ),
);

// Export for session-store to call on sign-out
export const clearAll = () => useCommandDraftStore.getState().clearAll();
