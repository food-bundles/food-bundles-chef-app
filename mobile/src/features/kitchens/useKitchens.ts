import { useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSessionStore } from '@/store/session-store';
import { useKitchenStore } from '@/store/kitchen-store';
import { queryKeys } from '@/api/query-keys';
import { adoptOldChanges } from '@/services/sync/adopt-old-changes';
import {
  listKitchens,
  createKitchen,
  updateKitchen,
  archiveKitchen,
  previewCurrencyChange,
  applyCurrencyChange,
} from '@/api/kitchens-api';
import type {
  CurrencyChangeBody,
  CurrencyChangeMode,
  KitchenCreateBody,
  KitchenUpdateBody,
  KitchenDto,
} from '@/api/kitchens-api';

function useChefId() {
  return useSessionStore((s) => s.chef?.id ?? '');
}

/** List all kitchens for the authenticated chef. Syncs into kitchen-store on success. */
export function useKitchens() {
  const chefId = useChefId();
  const setKitchens = useKitchenStore((s) => s.setKitchens);

  const query = useQuery<KitchenDto[]>({
    queryKey: queryKeys.kitchens.list(chefId),
    queryFn: () => listKitchens(),
    enabled: !!chefId,
  });

  useEffect(() => {
    if (query.data) {
      setKitchens(query.data);
      // The server's list of this chef's kitchens: their old queued changes become theirs (S4).
      void adoptOldChanges(query.data.map((k) => k.id));
    }
  }, [query.data, setKitchens]);

  return query;
}

/** Create a new kitchen and invalidate the list. */
export function useCreateKitchen() {
  const chefId = useChefId();
  const qc = useQueryClient();
  const setKitchens = useKitchenStore((s) => s.setKitchens);

  return useMutation({
    mutationFn: (body: KitchenCreateBody) => createKitchen(body),
    onSuccess: (newKitchen) => {
      // Optimistically update cache with new kitchen before refetch
      const queryKey = queryKeys.kitchens.list(chefId);
      const existing = qc.getQueryData<KitchenDto[]>(queryKey) ?? [];
      qc.setQueryData<KitchenDto[]>(queryKey, [...existing, newKitchen]);

      // Immediately set in kitchen store so activeKitchen is available
      setKitchens([...existing, newKitchen]);

      // Still invalidate to ensure we get latest from server
      void qc.invalidateQueries({ queryKey });
    },
  });
}

/** Update a kitchen and invalidate caches. */
export function useUpdateKitchen() {
  const chefId = useChefId();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ kitchenId, body }: { kitchenId: string; body: KitchenUpdateBody }) =>
      updateKitchen(kitchenId, body),
    onSuccess: (_data, { kitchenId }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.kitchens.list(chefId) });
      void qc.invalidateQueries({ queryKey: queryKeys.kitchens.detail(chefId, kitchenId) });
    },
  });
}

/** Archive a kitchen and invalidate caches. */
export function useArchiveKitchen() {
  const chefId = useChefId();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (kitchenId: string) => archiveKitchen(kitchenId),
    onSuccess: (_data, kitchenId) => {
      void qc.invalidateQueries({ queryKey: queryKeys.kitchens.list(chefId) });
      void qc.invalidateQueries({ queryKey: queryKeys.kitchens.detail(chefId, kitchenId) });
    },
  });
}

/** Preview a currency change (changes nothing on the server). Online only. */
export function usePreviewCurrencyChange(kitchenId: string) {
  return useMutation({
    mutationFn: (body: { to_currency: string; mode: CurrencyChangeMode }) =>
      previewCurrencyChange(kitchenId, body),
  });
}

/**
 * Apply a previewed currency change. Online only: it rewrites every menu price and
 * ingredient cost at once, so every cached query is refetched afterwards.
 */
export function useApplyCurrencyChange(kitchenId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CurrencyChangeBody) => applyCurrencyChange(kitchenId, body),
    onSuccess: () => {
      void qc.invalidateQueries();
    },
  });
}
