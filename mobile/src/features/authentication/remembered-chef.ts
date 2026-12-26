/**
 * The last chef who signed in on this phone (device bug B1).
 *
 * The first name and a masked phone are kept in kv-store (not secret: shown on Welcome as
 * "Welcome back, Aline"). The full phone number is kept in secure store, only to prefill the
 * sign-in screen. Signing out keeps both; "Remove this account from this device" clears them.
 * No token, code or PIN is ever stored here.
 */
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { persistStorage } from '@/lib/persist-storage';

const REMEMBERED_KEY = 'fb.chef.remembered.v1';
const PHONE_KEY = 'fb.chef.remembered_phone';

/** What Welcome shows for a returning chef. */
export interface RememberedChef {
  chefId: string;
  /** First word of the saved name; null before the profile step. */
  firstName: string | null;
  /** Only the last 3 digits are visible: "••• ••• 456". */
  maskedPhone: string;
}

/** The first word of a name ("Aline Uwase" → "Aline"), or null for an empty name. */
export function firstNameOf(name: string | null | undefined): string | null {
  const first = (name ?? '').trim().split(/\s+/)[0] ?? '';
  return first.length > 0 ? first : null;
}

/** A phone number with only its last 3 digits visible. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '•••';
  return `••• ••• ${digits.slice(-3)}`;
}

function isRememberedChef(value: unknown): value is RememberedChef {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.chefId === 'string' &&
    typeof record.maskedPhone === 'string' &&
    (record.firstName === null || typeof record.firstName === 'string')
  );
}

interface RememberedChefState {
  chef: RememberedChef | null;
  /** False until the saved value was read (Welcome waits for it). */
  hasHydrated: boolean;
  load: () => Promise<void>;
  /** Called after every sign-in and profile refresh (the name may have changed). */
  remember: (input: { id: string; name: string | null; phoneNumber: string }) => Promise<void>;
  /** "Remove this account from this device". */
  forget: () => Promise<void>;
}

/** The remembered chef (kv-store; storage errors fall back to "nobody remembered"). */
export const useRememberedChef = create<RememberedChefState>()((set, get) => ({
  chef: null,
  hasHydrated: false,

  async load() {
    const raw = await persistStorage.getItem(REMEMBERED_KEY);
    let chef: RememberedChef | null = null;
    if (typeof raw === 'string') {
      try {
        const parsed: unknown = JSON.parse(raw);
        chef = isRememberedChef(parsed) ? parsed : null;
      } catch {
        chef = null; // unreadable: treated as nobody remembered
      }
    }
    set({ chef, hasHydrated: true });
  },

  async remember({ id, name, phoneNumber }) {
    if (!phoneNumber.trim()) return;
    const previous = get().chef;
    const chef: RememberedChef = {
      chefId: id,
      // A call without a name (e.g. right after sign-in) keeps the name already known.
      firstName: firstNameOf(name) ?? (previous?.chefId === id ? previous.firstName : null),
      maskedPhone: maskPhone(phoneNumber),
    };
    set({ chef, hasHydrated: true });
    await persistStorage.setItem(REMEMBERED_KEY, JSON.stringify(chef));
    try {
      await SecureStore.setItemAsync(PHONE_KEY, phoneNumber);
    } catch {
      // Not stored: the sign-in screen then starts empty, which is harmless.
    }
  },

  async forget() {
    set({ chef: null, hasHydrated: true });
    await persistStorage.removeItem(REMEMBERED_KEY);
    try {
      await SecureStore.deleteItemAsync(PHONE_KEY);
    } catch {
      // Nothing stored.
    }
  },
}));

/** The remembered full phone number, to prefill the sign-in screen; null when none. */
export async function rememberedPhone(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(PHONE_KEY);
  } catch {
    return null;
  }
}
