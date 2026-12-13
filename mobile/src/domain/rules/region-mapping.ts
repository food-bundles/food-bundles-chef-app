/**
 * Pure functions for mapping country codes to currencies and timezones.
 * Used to auto-fill kitchen regional settings from chef's phone country.
 */

/**
 * Maps ISO 3166-1 alpha-2 country codes to ISO 4217 currency codes.
 * For countries with multiple currencies, returns the most commonly used one.
 * Based on current (2026) official currencies per country.
 */
const COUNTRY_TO_CURRENCY: Record<string, string> = {
  // Africa
  RW: 'RWF', // Rwanda Franc
  KE: 'KES', // Kenya Shilling
  UG: 'UGX', // Uganda Shilling
  TZ: 'TZS', // Tanzania Shilling
  BI: 'BIF', // Burundi Franc
  CD: 'CDF', // Congo Franc
  ZA: 'ZAR', // South African Rand
  NG: 'NGN', // Nigerian Naira
  GH: 'GHS', // Ghanaian Cedi
  ET: 'ETB', // Ethiopian Birr
  EG: 'EGP', // Egyptian Pound
  MA: 'MAD', // Moroccan Dirham
  TN: 'TND', // Tunisian Dinar
  DZ: 'DZD', // Algerian Dinar
  
  // Europe
  FR: 'EUR', // Euro
  DE: 'EUR',
  IT: 'EUR',
  ES: 'EUR',
  PT: 'EUR',
  BE: 'EUR',
  NL: 'EUR',
  AT: 'EUR',
  GR: 'EUR',
  IE: 'EUR',
  GB: 'GBP', // British Pound
  CH: 'CHF', // Swiss Franc
  NO: 'NOK', // Norwegian Krone
  SE: 'SEK', // Swedish Krona
  DK: 'DKK', // Danish Krone
  PL: 'PLN', // Polish Zloty
  CZ: 'CZK', // Czech Koruna
  HU: 'HUF', // Hungarian Forint
  RO: 'RON', // Romanian Leu
  
  // Americas
  US: 'USD', // US Dollar
  CA: 'CAD', // Canadian Dollar
  MX: 'MXN', // Mexican Peso
  BR: 'BRL', // Brazilian Real
  AR: 'ARS', // Argentine Peso
  CL: 'CLP', // Chilean Peso
  CO: 'COP', // Colombian Peso
  PE: 'PEN', // Peruvian Sol
  
  // Asia
  CN: 'CNY', // Chinese Yuan
  JP: 'JPY', // Japanese Yen
  IN: 'INR', // Indian Rupee
  ID: 'IDR', // Indonesian Rupiah
  TH: 'THB', // Thai Baht
  VN: 'VND', // Vietnamese Dong
  PH: 'PHP', // Philippine Peso
  MY: 'MYR', // Malaysian Ringgit
  SG: 'SGD', // Singapore Dollar
  KR: 'KRW', // South Korean Won
  PK: 'PKR', // Pakistani Rupee
  BD: 'BDT', // Bangladeshi Taka
  
  // Middle East
  AE: 'AED', // UAE Dirham
  SA: 'SAR', // Saudi Riyal
  IL: 'ILS', // Israeli Shekel
  TR: 'TRY', // Turkish Lira
  
  // Oceania
  AU: 'AUD', // Australian Dollar
  NZ: 'NZD', // New Zealand Dollar
};

/**
 * Maps ISO 3166-1 alpha-2 country codes to default IANA timezone.
 * For countries with multiple zones, returns the capital/most populous zone.
 */
const COUNTRY_TO_TIMEZONE: Record<string, string> = {
  // Africa
  RW: 'Africa/Kigali',
  KE: 'Africa/Nairobi',
  UG: 'Africa/Kampala',
  TZ: 'Africa/Dar_es_Salaam',
  BI: 'Africa/Bujumbura',
  CD: 'Africa/Kinshasa',
  ZA: 'Africa/Johannesburg',
  NG: 'Africa/Lagos',
  GH: 'Africa/Accra',
  ET: 'Africa/Addis_Ababa',
  EG: 'Africa/Cairo',
  MA: 'Africa/Casablanca',
  TN: 'Africa/Tunis',
  DZ: 'Africa/Algiers',
  
  // Europe
  FR: 'Europe/Paris',
  DE: 'Europe/Berlin',
  IT: 'Europe/Rome',
  ES: 'Europe/Madrid',
  PT: 'Europe/Lisbon',
  BE: 'Europe/Brussels',
  NL: 'Europe/Amsterdam',
  AT: 'Europe/Vienna',
  GR: 'Europe/Athens',
  IE: 'Europe/Dublin',
  GB: 'Europe/London',
  CH: 'Europe/Zurich',
  NO: 'Europe/Oslo',
  SE: 'Europe/Stockholm',
  DK: 'Europe/Copenhagen',
  PL: 'Europe/Warsaw',
  CZ: 'Europe/Prague',
  HU: 'Europe/Budapest',
  RO: 'Europe/Bucharest',
  
  // Americas
  US: 'America/New_York', // Most populous timezone
  CA: 'America/Toronto',
  MX: 'America/Mexico_City',
  BR: 'America/Sao_Paulo',
  AR: 'America/Argentina/Buenos_Aires',
  CL: 'America/Santiago',
  CO: 'America/Bogota',
  PE: 'America/Lima',
  
  // Asia
  CN: 'Asia/Shanghai',
  JP: 'Asia/Tokyo',
  IN: 'Asia/Kolkata',
  ID: 'Asia/Jakarta',
  TH: 'Asia/Bangkok',
  VN: 'Asia/Ho_Chi_Minh',
  PH: 'Asia/Manila',
  MY: 'Asia/Kuala_Lumpur',
  SG: 'Asia/Singapore',
  KR: 'Asia/Seoul',
  PK: 'Asia/Karachi',
  BD: 'Asia/Dhaka',
  
  // Middle East
  AE: 'Asia/Dubai',
  SA: 'Asia/Riyadh',
  IL: 'Asia/Jerusalem',
  TR: 'Europe/Istanbul',
  
  // Oceania
  AU: 'Australia/Sydney',
  NZ: 'Pacific/Auckland',
};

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
  const currency = COUNTRY_TO_CURRENCY[code] ?? COUNTRY_TO_CURRENCY.RW;
  const timezone = COUNTRY_TO_TIMEZONE[code] ?? COUNTRY_TO_TIMEZONE.RW;
  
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
 * Gets region defaults from device locale OR phone number.
 * Priority: device region code > phone number dial code > Rwanda
 * 
 * @param deviceCountry - Country from device locale (e.g. from expo-localization)
 * @param phoneNumber - Chef's phone number with country code
 * @returns Complete region mapping (country, currency, timezone)
 */
export function getRegionDefaults(
  deviceCountry: string | null | undefined,
  phoneNumber: string | null | undefined
): RegionMapping {
  // Priority 1: Device country
  if (deviceCountry) {
    return mapCountryToRegion(deviceCountry);
  }
  
  // Priority 2: Extract from phone number
  const countryFromPhone = extractCountryFromPhone(phoneNumber);
  return mapCountryToRegion(countryFromPhone);
}
