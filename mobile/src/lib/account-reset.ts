/**
 * In-memory state that belongs to the signed-in chef (kitchens, drafts, the server data cache)
 * registers here how to empty itself; signing out runs every reset (security hardening S4), so
 * the next chef on the phone starts from nothing. Saved copies are removed separately.
 */
type AccountReset = () => void | Promise<void>;

const resets = new Set<AccountReset>();

/**
 * Register what to empty when the chef signs out.
 * @returns A function that removes the registration again.
 */
export function registerAccountReset(reset: AccountReset): () => void {
  resets.add(reset);
  return () => {
    resets.delete(reset);
  };
}

/** Run every registered reset. A failing reset never stops the others. */
export async function resetAccountState(): Promise<void> {
  for (const reset of resets) {
    try {
      await reset();
    } catch {
      // Nothing more can be emptied here; the next registered state is still reset.
    }
  }
}
