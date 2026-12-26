import { create } from 'zustand';

/** Where a sign-out started from Profile or Settings is (security hardening S4). */
export type SignOutStep = 'idle' | 'sending' | 'signing-out';

interface SignOutProgressState {
  step: SignOutStep;
  setStep: (step: SignOutStep) => void;
}

/** Drives the "Sending your changes…" / "Signing out…" overlay. */
export const useSignOutProgress = create<SignOutProgressState>()((set) => ({
  step: 'idle',
  setStep: (step) => set({ step }),
}));
