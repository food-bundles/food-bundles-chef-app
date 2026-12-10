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
    // Provide defaults while loading or when no kitchen selected
    placeholderData: {
      stock: true,
      requisition: true,
      commands: false,
      menu: false,
      receiving: false,
      assistant: true,
    },
  });
}

/**
 * Update one or more feature flags for a kitchen.
 * Uses optimistic update for immediate UI feedback.
 */
export function useUpdateFeatureFlags(kitchenId: string) {
  const qc = useQueryClient();
  const queryKey = queryKeys.kitchens.features(kitchenId);

  return useMutation({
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
    onError: (_error, _variables, context) => {
      // Rollback on error
      if (context?.previous) {
        qc.setQueryData(queryKey, context.previous);
      }
    },
    onSettled: () => {
      // Refetch after mutation
      void qc.invalidateQueries({ queryKey });
    },
  });
}
