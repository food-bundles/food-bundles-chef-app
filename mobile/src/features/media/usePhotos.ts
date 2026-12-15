/**
 * Save the chef photo and the kitchen image on the server (round 3, R2).
 *
 * The picked photo is resized and re-encoded as JPEG on the phone (under 1 MB, metadata such
 * as GPS dropped) before it is uploaded. Online only: a failed upload keeps the previous image.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ChefProfile } from '@/api/auth-api';
import type { KitchenDto } from '@/api/kitchens-api';
import {
  removeChefPhoto,
  removeKitchenImage,
  uploadChefPhoto,
  uploadKitchenImage,
} from '@/api/media-api';
import { queryKeys } from '@/api/query-keys';
import { API_BASE_URL } from '@/api/config';
import { prepareImageForAi } from '@/features/ai/image-prep';
import { resolveImageUrl } from '@/lib/image-url';
import { useKitchenStore } from '@/store/kitchen-store';
import { useSessionStore } from '@/store/session-store';

/** A stored image URL the app can load, or null (then the initial or the icon is shown). */
export function imageSource(url: string | null | undefined): string | null {
  return resolveImageUrl(url, API_BASE_URL);
}

async function prepared(localUri: string): Promise<string> {
  return (await prepareImageForAi(localUri, 'dish')).uri;
}

/** Upload (a local file URI) or remove (null) the signed-in chef's photo. */
export function useChefPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (localUri: string | null): Promise<ChefProfile> =>
      localUri === null ? removeChefPhoto() : uploadChefPhoto(await prepared(localUri)),
    onSuccess: (profile) => {
      const { chef, updateChef } = useSessionStore.getState();
      if (chef) updateChef({ ...chef, photoUrl: profile.photo_url ?? null });
      qc.setQueryData(['me', profile.id], profile);
    },
  });
}

/** Upload (a local file URI) or remove (null) a kitchen's image. */
export function useKitchenImage() {
  const qc = useQueryClient();
  const chefId = useSessionStore((s) => s.chef?.id ?? '');
  return useMutation({
    mutationFn: async ({
      kitchenId,
      localUri,
    }: {
      kitchenId: string;
      localUri: string | null;
    }): Promise<KitchenDto> =>
      localUri === null
        ? removeKitchenImage(kitchenId)
        : uploadKitchenImage(kitchenId, await prepared(localUri)),
    onSuccess: (updated) => {
      const key = queryKeys.kitchens.list(chefId);
      const list = qc.getQueryData<KitchenDto[]>(key);
      if (list) {
        qc.setQueryData<KitchenDto[]>(
          key,
          list.map((k) => (k.id === updated.id ? updated : k)),
        );
      }
      useKitchenStore.getState().updateKitchen(updated);
      void qc.invalidateQueries({ queryKey: key });
    },
  });
}
