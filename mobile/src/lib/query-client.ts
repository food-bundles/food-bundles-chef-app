import { QueryClient } from '@tanstack/react-query';
import { registerAccountReset } from './account-reset';

/** The app's one query client: server data cached in memory only. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 1000 * 60 * 5,
    },
  },
});

// The cached server data belongs to the signed-in chef (security hardening S4).
registerAccountReset(async () => {
  await queryClient.cancelQueries();
  queryClient.clear();
});
