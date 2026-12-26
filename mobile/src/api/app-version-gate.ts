/**
 * The chef server's answer to an app version it no longer accepts: HTTP 426 Upgrade Required
 * (security hardening S2.4). Every request path reports the status here, and the app config
 * store registers what to do (show "Update required"), so no screen handles 426 itself.
 * Never a sign-out: unsent changes stay on the phone for the updated app.
 */

/** HTTP 426 Upgrade Required. */
export const UPGRADE_REQUIRED_STATUS = 426;

let onUpgradeRequired: (() => void) | null = null;

/** Set (or clear, with null) what happens when the server refuses this app version. */
export function setUpgradeRequiredHandler(handler: (() => void) | null): void {
  onUpgradeRequired = handler;
}

/** Report the HTTP status of a chef server answer; only 426 does anything. */
export function reportServerStatus(status: number): void {
  if (status === UPGRADE_REQUIRED_STATUS) onUpgradeRequired?.();
}
