/**
 * "Remove this account from this device" on Welcome, while nobody is signed in (security
 * hardening S4). The rest of the account left the phone when it signed out; what may remain is
 * the remembered name and phone, the changes the chef kept ("Keep them for me") and a profile
 * change waiting to be sent.
 */
import { mutationQueueRepo } from '@/data/service-container';
import { discardPendingProfileFor } from './profile-sync';
import { useRememberedChef } from './remembered-chef';

/** How many changes of this chef wait on the phone (for the warning); 0 when unknown. */
export async function keptChangesOf(chefId: string): Promise<number> {
  try {
    return await mutationQueueRepo.countForChef(chefId);
  } catch {
    // Storage unavailable: the warning then does not mention unsent changes.
    return 0;
  }
}

/** Forget the account on this phone: its kept changes, its waiting profile change, its name and phone. */
export async function forgetAccountOnDevice(chefId: string): Promise<void> {
  try {
    await mutationQueueRepo.deleteForChef(chefId);
  } catch {
    // Storage unavailable: the kept changes are still deleted 30 days after the sign-out.
  }
  await discardPendingProfileFor(chefId);
  await useRememberedChef.getState().forget();
}
