/**
 * Pure functions for mapping country codes to currencies and timezones.
 * Used to auto-fill kitchen regional settings from chef's phone country.
 */
import {
  COMPREHENSIVE_CURRENCY_MAP,
  COMPREHENSIVE_TIMEZONE_MAP,
} from './comprehensive-country-mappings';
import { COUNTRIES } from '@/data/countries';

export interface RegionMapping {
  country: string;
  currency: string;
  timezone: string;
}

/**
 * Maps a country code to its default currency and timezone.
 * Falls back to Rwanda (RW) if country not found.
 *
 * @param countryCode - ISO 3166-1 alpha-2 country code (e.g. "RW", "KE")
 * @returns Currency code (ISO 4217) and timezone (IANA)
 */
export function mapCountryToRegion(countryCode: string | null | undefined): RegionMapping {
  const code = (countryCode ?? 'RW').toUpperCase();
  const currency = COMPREHENSIVE_CURRENCY_MAP[code] ?? COMPREHENSIVE_CURRENCY_MAP.RW ?? 'RWF';
  const timezone =
    COMPREHENSIVE_TIMEZONE_MAP[code] ?? COMPREHENSIVE_TIMEZONE_MAP.RW ?? 'Africa/Kigali';

  return {
    country: code,
    currency,
    timezone,
  };
}

/** Where several countries share a dial code, the one a number most likely belongs to. */
const SHARED_DIAL_CODE_DEFAULT: Readonly<Record<string, string>> = { '1': 'US', '7': 'RU' };

/** Dial codes (digits only) to ISO country, longest first so "+1684" wins over "+1". */
const DIAL_CODES: readonly { digits: string; iso: string }[] = (() => {
  const byDigits = new Map<string, string>();
  for (const c of COUNTRIES) {
    const digits = c.dialCode.replace(/\D/g, '');
    if (!digits) continue;
    const preferred = SHARED_DIAL_CODE_DEFAULT[digits];
    if (!byDigits.has(digits) || preferred === c.iso) byDigits.set(digits, c.iso);
  }
  return [...byDigits.entries()]
    .map(([digits, iso]) => ({ digits, iso }))
    .sort((a, b) => b.digits.length - a.digits.length);
})();

/**
 * Country of a phone number from its international dial code, for every country in
 * `src/data/countries.ts`. Null when there is no number or the code is unknown.
 *
 * @param phoneNumber - Phone number with country code (e.g. "+250788123456")
 * @returns ISO 3166-1 alpha-2 country code, or null
 */
export function countryFromPhone(phoneNumber: string | null | undefined): string | null {
  const digits = (phoneNumber ?? '').replace(/\D/g, '');
  if (!digits) return null;
  return DIAL_CODES.find((d) => digits.startsWith(d.digits))?.iso ?? null;
}

/**
 * Extracts the country code from a phone number's dial code.
 * Falls back to Rwanda when it cannot be determined (see `countryFromPhone` for a null).
 *
 * @param phoneNumber - Phone number with country code (e.g. "+250788123456")
 * @returns ISO 3166-1 alpha-2 country code
 */
export function extractCountryFromPhone(phoneNumber: string | null | undefined): string {
  return countryFromPhone(phoneNumber) ?? 'RW';
}

/**
 * Gets region defaults with correct precedence.
 * Priority: (1) chef's saved country, (2) phone dial code, (3) device region, (4) Rwanda
 *
 * @param chefSavedCountry - Chef's explicitly saved country code (from backend)
 * @param phoneNumber - Chef's phone number with country code
 * @param deviceCountry - Country from device locale (e.g. from expo-localization)
 * @returns Complete region mapping (country, currency, timezone)
 */
export function getRegionDefaults(
  chefSavedCountry: string | null | undefined,
  phoneNumber: string | null | undefined,
  deviceCountry: string | null | undefined,
): RegionMapping {
  // Priority 1: Chef's saved country (from phone country code at login)
  if (chefSavedCountry) {
    return mapCountryToRegion(chefSavedCountry);
  }

  // Priority 2: the phone number's dial code (a +250 number is Rwanda whatever the device says)
  const fromPhone = countryFromPhone(phoneNumber);
  if (fromPhone) {
    return mapCountryToRegion(fromPhone);
  }

  // Priority 3: Device region
  if (deviceCountry) {
    return mapCountryToRegion(deviceCountry);
  }

  // Priority 4: Rwanda fallback
  return mapCountryToRegion('RW');
}
