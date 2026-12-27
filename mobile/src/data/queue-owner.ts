/**
 * The chef whose queued changes this phone shows and sends (security hardening S4): the
 * signed-in chef, set by the session store. While nobody is signed in it is null, and then no
 * queued change is shown, sent or added.
 */
let owner: string | null = null;

/** Set (or clear, with null) the chef whose queued changes are shown and sent. */
export function setQueueOwner(chefId: string | null): void {
  owner = chefId;
}

/** The chef whose queued changes are shown and sent, or null while signed out. */
export function queueOwner(): string | null {
  return owner;
}
