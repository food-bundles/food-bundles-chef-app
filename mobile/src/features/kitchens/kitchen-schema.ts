import { z } from 'zod';
import { isCurrency } from '@/lib/money';
import { isCountry } from '@/lib/regions';

/** 24-hour "HH:MM". */
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Error key (translated as kitchens.errors.closingTime), not user-facing text. */
const CLOSING_TIME_ERROR = 'closingTime';

export const kitchenSchema = z.object({
  name: z
    .string()
    .min(2, 'Kitchen name must be at least 2 characters')
    .max(60, 'Kitchen name must be 60 characters or fewer')
    .trim(),
  // location (city) is required — #18
  cuisineType: z
    .string()
    .min(1, 'City or location is required')
    .max(40, 'Location too long')
    .trim(),
  address: z.string().max(120, 'Address too long').trim().optional().or(z.literal('')),
  seatingCapacity: z
    .string()
    .optional()
    .refine(
      (v) => !v || /^\d+$/.test(v),
      'Seating capacity must be a whole number',
    )
    .refine(
      (v) => !v || parseInt(v, 10) <= 2000,
      'Seating capacity cannot exceed 2,000',
    ),
  // Chosen by the chef (device suggestions preselected); no country is assumed.
  country: z.string().refine((v) => isCountry(v), 'country'),
  currency: z.string().refine((v) => isCurrency(v), 'currency'),
  timezone: z.string().min(1, 'timezone'),
  // Service hours (Home's state). Closing is after opening on the same day.
  openingTime: z.string().regex(CLOCK, 'openingTime'),
  closingTime: z.string().regex(CLOCK, 'closingTime'),
}).refine(
  (v) => !CLOCK.test(v.openingTime) || !CLOCK.test(v.closingTime) || v.closingTime > v.openingTime,
  { path: ['closingTime'], message: CLOSING_TIME_ERROR },
);

/** Digits typed into a time field → "HH:MM" as the chef types (a colon after two digits). */
export function sanitiseClockInput(text: string): string {
  const digits = text.replace(/[^0-9]/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
}

export type KitchenFormValues = z.infer<typeof kitchenSchema>;

/** True for a valid 24-hour "HH:MM". */
export function isClock(value: unknown): value is string {
  return typeof value === 'string' && CLOCK.test(value);
}

/**
 * Times offered by the opening/closing picker: every `stepMinutes` from 00:00, plus `current`
 * when it is a valid time off the grid (an older kitchen saved at 07:10 keeps its time).
 */
export function timeSlots(stepMinutes = 15, current?: string | null): string[] {
  const step = Math.max(1, Math.floor(stepMinutes));
  const slots: string[] = [];
  for (let m = 0; m < 24 * 60; m += step) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    slots.push(`${hh}:${mm}`);
  }
  if (isClock(current) && !slots.includes(current)) {
    slots.push(current);
    slots.sort();
  }
  return slots;
}

/**
 * Restore a saved kitchen draft over the form defaults.
 *
 * Round 3 bug: the draft replaced the defaults wholesale, so a time the chef had cleared (or a
 * draft saved by an older version without times) came back empty with "Use 24-hour time".
 * Now a draft value is used only when it is usable; times must be valid, and the region
 * fields must not be blank. Everything else falls back to the defaults.
 */
export function restoreKitchenDraft(
  draft: Partial<Record<keyof KitchenFormValues, unknown>> | null | undefined,
  defaults: KitchenFormValues,
): KitchenFormValues {
  if (!draft) return defaults;
  const text = (key: keyof KitchenFormValues): string => {
    const value = draft[key];
    return typeof value === 'string' ? value : (defaults[key] ?? '');
  };
  const nonBlank = (key: 'country' | 'currency' | 'timezone'): string => {
    const value = text(key).trim();
    return value || defaults[key];
  };
  return {
    name: text('name'),
    cuisineType: text('cuisineType'),
    address: text('address'),
    seatingCapacity: text('seatingCapacity'),
    country: nonBlank('country'),
    currency: nonBlank('currency'),
    timezone: nonBlank('timezone'),
    openingTime: isClock(draft.openingTime) ? draft.openingTime : defaults.openingTime,
    closingTime: isClock(draft.closingTime) ? draft.closingTime : defaults.closingTime,
  };
}
