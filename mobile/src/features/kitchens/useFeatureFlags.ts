import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/query-keys';
import {
  getKitchenFeatures,
  updateKitchenFeatures,
  type KitchenFeaturesDto,
  type KitchenFeaturesUpdateBody,
} from '@/api/kitchens-api';

/**
 * Get feature flags for a kitchen.
 * Returns defaults if kitchen ID is null/undefined (no active kitchen).
 */
export function useFeatureFlags(kitchenId: string | null | undefined) {
  return useQuery<KitchenFeaturesDto>({
    queryKey: queryKeys.kitchens.features(kitchenId ?? ''),
    queryFn: () => getKitchenFeatures(kitchenId!),
    enabled: !!kitchenId,
    staleTime: 60_000, // Cache for 1 minute
  });
}

/**
 * Update one or more feature flags for a kitchen.
 * Uses optimistic update for immediate UI feedback.
 *
 * UI feedback (28 Dec): a switch turned on and then flipped back. Toggles now run one after
 * another for a kitchen (mutation scope), each server answer is kept as the truth, and the
 * flags are reloaded only after the last toggle, so a reload started by an earlier toggle can
 * no longer overwrite a later one.
 */
export function useUpdateFeatureFlags(kitchenId: string) {
  const qc = useQueryClient();
  const queryKey = queryKeys.kitchens.features(kitchenId);
  const mutationKey = ['kitchens', 'features', 'update', kitchenId] as const;

  return useMutation({
    mutationKey,
    scope: { id: `kitchen-features-${kitchenId}` },
    mutationFn: (body: KitchenFeaturesUpdateBody) => updateKitchenFeatures(kitchenId, body),
    onMutate: async (variables) => {
      // Cancel outgoing refetches
      await qc.cancelQueries({ queryKey });

      // Snapshot previous value
      const previous = qc.getQueryData<KitchenFeaturesDto>(queryKey);

      // Optimistically update
      if (previous) {
        qc.setQueryData<KitchenFeaturesDto>(queryKey, {
          ...previous,
          ...variables,
        });
      }

      return { previous };
    },
    onSuccess: (saved, variables) => {
      // The server's answer, with any toggle still waiting kept as the chef set it.
      const current = qc.getQueryData<KitchenFeaturesDto>(queryKey);
      const waiting = current ? pendingChanges(current, saved, variables) : {};
      qc.setQueryData<KitchenFeaturesDto>(queryKey, { ...saved, ...waiting });
    },
    onError: (_error, _variables, context) => {
      // Rollback on error
      if (context?.previous) {
        qc.setQueryData(queryKey, context.previous);
      }
    },
    onSettled: () => {
      // Reload once the last toggle for this kitchen is done (this one still counts).
      if (qc.isMutating({ mutationKey }) <= 1) void qc.invalidateQueries({ queryKey });
    },
  });
}

/**
 * Flags shown on screen that differ from the server's answer and were not part of this toggle:
 * toggles the chef made since, still waiting their turn. They stay as the chef set them.
 */
export function pendingChanges(
  shown: KitchenFeaturesDto,
  saved: KitchenFeaturesDto,
  sent: KitchenFeaturesUpdateBody,
): KitchenFeaturesUpdateBody {
  const out: KitchenFeaturesUpdateBody = {};
  (Object.keys(shown) as (keyof KitchenFeaturesDto)[]).forEach((key) => {
    if (!(key in sent) && key in saved && shown[key] !== saved[key]) out[key] = shown[key];
  });
  return out;
}
