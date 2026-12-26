/**
 * Whether ordering through Food Bundles is offered (security hardening S2.3). The one rule
 * every Food Bundles ordering entry reads: "Set up ordering", checkout, My orders and the Food
 * Bundles products. The requisition list, its PDF and sharing never depend on it.
 */
import { isFoodBundlesConfigured } from '@/api/config';
import { useFbOrderingSwitch } from '@/store/app-config-store';

/**
 * On only when the build has a Food Bundles address AND the chef server's switch
 * (`fb_ordering_enabled`, off until the owner's supervised live order) is on.
 */
export function fbOrderingAvailable(configured: boolean, serverSwitch: boolean): boolean {
  return configured && serverSwitch;
}

/** {@link fbOrderingAvailable} for this build and the server's last app config. */
export function useFbOrderingAvailable(): boolean {
  return fbOrderingAvailable(isFoodBundlesConfigured(), useFbOrderingSwitch());
}
