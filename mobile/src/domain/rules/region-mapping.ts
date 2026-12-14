/**
 * Pure functions for mapping country codes to currencies and timezones.
 * Used to auto-fill kitchen regional settings from chef's phone country.
 */
import {
  COMPREHENSIVE_CURRENCY_MAP,
  COMPREHENSIVE_TIMEZONE_MAP,
} from './comprehensive-country-mappings';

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

/**
 * Extracts country code from a phone number's dial code.
 * Very basic implementation - only handles common patterns.
 * Falls back to Rwanda if unable to determine.
 *
 * @param phoneNumber - Phone number with country code (e.g. "+250788123456")
 * @returns ISO 3166-1 alpha-2 country code
 */
export function extractCountryFromPhone(phoneNumber: string | null | undefined): string {
  if (!phoneNumber) return 'RW';

  // Remove all non-digits
  const digits = phoneNumber.replace(/\D/g, '');

  // Common East African codes
  if (digits.startsWith('250')) return 'RW'; // Rwanda
  if (digits.startsWith('254')) return 'KE'; // Kenya
  if (digits.startsWith('256')) return 'UG'; // Uganda
  if (digits.startsWith('255')) return 'TZ'; // Tanzania
  if (digits.startsWith('257')) return 'BI'; // Burundi

  // Other African codes
  if (digits.startsWith('234')) return 'NG'; // Nigeria
  if (digits.startsWith('233')) return 'GH'; // Ghana
  if (digits.startsWith('27')) return 'ZA'; // South Africa
  if (digits.startsWith('20')) return 'EG'; // Egypt

  // Common international codes
  if (digits.startsWith('1')) return 'US'; // US/Canada
  if (digits.startsWith('44')) return 'GB'; // UK
  if (digits.startsWith('33')) return 'FR'; // France
  if (digits.startsWith('49')) return 'DE'; // Germany
  if (digits.startsWith('86')) return 'CN'; // China
  if (digits.startsWith('91')) return 'IN'; // India

  // Default to Rwanda
  return 'RW';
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

  // Priority 2: Extract from phone number dial code
  const countryFromPhone = extractCountryFromPhone(phoneNumber);
  if (countryFromPhone !== 'RW' || !deviceCountry) {
    return mapCountryToRegion(countryFromPhone);
  }

  // Priority 3: Device region
  if (deviceCountry) {
    return mapCountryToRegion(deviceCountry);
  }

  // Priority 4: Rwanda fallback
  return mapCountryToRegion('RW');
}
