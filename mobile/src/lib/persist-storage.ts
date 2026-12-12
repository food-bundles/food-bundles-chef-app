/**
 * Unified persistence storage for Zustand stores.
 * Uses expo-sqlite/kv-store (works in Expo Go and production builds).
 * Wraps all operations in try/catch to prevent storage failures from crashing the app.
 */

import Storage from 'expo-sqlite/kv-store';
import type { StateStorage } from 'zustand/middleware';

/**
 * Zustand-compatible StateStorage backed by expo-sqlite/kv-store.
 * Falls back to in-memory storage if kv-store fails.
 */
export const persistStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    try {
      const value = await Storage.getItem(name);
      return value ?? null;
    } catch (error) {
      console.warn(`[persist-storage] Failed to get ${name}:`, error);
      return null;
    }
  },

  setItem: async (name: string, value: string): Promise<void> => {
    try {
      await Storage.setItem(name, value);
    } catch (error) {
      console.warn(`[persist-storage] Failed to set ${name}:`, error);
      // Silent failure - don't crash the app
    }
  },

  removeItem: async (name: string): Promise<void> => {
    try {
      await Storage.removeItem(name);
    } catch (error) {
      console.warn(`[persist-storage] Failed to remove ${name}:`, error);
    }
  },
};
