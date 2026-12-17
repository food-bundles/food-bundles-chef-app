import { request } from './http-client';

/** One kitchen day with data (chef backend `HomeDay`). */
export interface HomeDayDto {
  /** "YYYY-MM-DD", kitchen day. */
  day: string;
  commands_total: number;
  commands_served: number;
  commands_cancelled: number;
  commands_declined: number;
  lines_received: number;
  stock_counts: number;
}

/** `GET /kitchens/{id}/home/history` (round 3, R6). */
export interface HomeHistoryDto {
  /** The kitchen's today, "YYYY-MM-DD". */
  today: string;
  /** Time of the last stock count (ISO), or null when the kitchen never counted. */
  last_count_at: string | null;
  /** Days with data in the window, newest first. */
  days: HomeDayDto[];
}

/** Commands, received lines and stock counts for the last `days` days (today included). */
export function getHomeHistory(kitchenId: string, days = 7): Promise<HomeHistoryDto> {
  return request<HomeHistoryDto>(`/kitchens/${kitchenId}/home/history?days=${days}`);
}
