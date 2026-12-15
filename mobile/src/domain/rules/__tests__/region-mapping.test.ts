import {
  countryFromPhone,
  extractCountryFromPhone,
  getRegionDefaults,
  mapCountryToRegion,
} from '../region-mapping';

describe('mapCountryToRegion', () => {
  it('maps Rwanda correctly', () => {
    const result = mapCountryToRegion('RW');
    expect(result).toEqual({
      country: 'RW',
      currency: 'RWF',
      timezone: 'Africa/Kigali',
    });
  });

  it('maps Kenya correctly', () => {
    const result = mapCountryToRegion('KE');
    expect(result).toEqual({
      country: 'KE',
      currency: 'KES',
      timezone: 'Africa/Nairobi',
    });
  });

  it('maps France to EUR and Paris timezone', () => {
    const result = mapCountryToRegion('FR');
    expect(result).toEqual({
      country: 'FR',
      currency: 'EUR',
      timezone: 'Europe/Paris',
    });
  });

  it('maps US to USD and New York timezone', () => {
    const result = mapCountryToRegion('US');
    expect(result).toEqual({
      country: 'US',
      currency: 'USD',
      timezone: 'America/New_York',
    });
  });

  it('handles lowercase country codes', () => {
    const result = mapCountryToRegion('rw');
    expect(result.country).toBe('RW');
    expect(result.currency).toBe('RWF');
  });

  it('falls back to Rwanda for unknown countries', () => {
    const result = mapCountryToRegion('XX');
    expect(result).toEqual({
      country: 'XX',
      currency: 'RWF',
      timezone: 'Africa/Kigali',
    });
  });

  it('falls back to Rwanda for null', () => {
    const result = mapCountryToRegion(null);
    expect(result.country).toBe('RW');
    expect(result.currency).toBe('RWF');
  });

  it('falls back to Rwanda for undefined', () => {
    const result = mapCountryToRegion(undefined);
    expect(result.country).toBe('RW');
    expect(result.currency).toBe('RWF');
  });
});

describe('extractCountryFromPhone', () => {
  it('extracts Rwanda from +250', () => {
    expect(extractCountryFromPhone('+250788123456')).toBe('RW');
    expect(extractCountryFromPhone('250788123456')).toBe('RW');
    expect(extractCountryFromPhone('+250 788 123 456')).toBe('RW');
  });

  it('extracts Kenya from +254', () => {
    expect(extractCountryFromPhone('+254712345678')).toBe('KE');
  });

  it('extracts Uganda from +256', () => {
    expect(extractCountryFromPhone('+256771234567')).toBe('UG');
  });

  it('extracts Tanzania from +255', () => {
    expect(extractCountryFromPhone('+255761234567')).toBe('TZ');
  });

  it('extracts Burundi from +257', () => {
    expect(extractCountryFromPhone('+25779123456')).toBe('BI');
  });

  it('extracts Nigeria from +234', () => {
    expect(extractCountryFromPhone('+2348012345678')).toBe('NG');
  });

  it('extracts South Africa from +27', () => {
    expect(extractCountryFromPhone('+27821234567')).toBe('ZA');
  });

  it('extracts US from +1', () => {
    expect(extractCountryFromPhone('+15551234567')).toBe('US');
  });

  it('extracts UK from +44', () => {
    expect(extractCountryFromPhone('+447911123456')).toBe('GB');
  });

  it('extracts France from +33', () => {
    expect(extractCountryFromPhone('+33612345678')).toBe('FR');
  });

  it('extracts China from +86', () => {
    expect(extractCountryFromPhone('+8613812345678')).toBe('CN');
  });

  it('extracts India from +91', () => {
    expect(extractCountryFromPhone('+919876543210')).toBe('IN');
  });

  it('handles numbers without + prefix', () => {
    expect(extractCountryFromPhone('250788123456')).toBe('RW');
  });

  it('handles numbers with spaces and dashes', () => {
    expect(extractCountryFromPhone('+250-788-123-456')).toBe('RW');
    expect(extractCountryFromPhone('+254 712 345 678')).toBe('KE');
  });

  it('falls back to Rwanda for null', () => {
    expect(extractCountryFromPhone(null)).toBe('RW');
  });

  it('falls back to Rwanda for undefined', () => {
    expect(extractCountryFromPhone(undefined)).toBe('RW');
  });

  it('falls back to Rwanda for empty string', () => {
    expect(extractCountryFromPhone('')).toBe('RW');
  });

  it('falls back to Rwanda for unrecognized codes', () => {
    expect(extractCountryFromPhone('+999123456789')).toBe('RW');
  });
});

describe('getRegionDefaults', () => {
  it('prioritizes chef saved country over all', () => {
    const result = getRegionDefaults('KE', '+250788123456', 'UG');
    expect(result).toEqual({
      country: 'KE',
      currency: 'KES',
      timezone: 'Africa/Nairobi',
    });
  });

  it('uses phone number when chef country is null', () => {
    const result = getRegionDefaults(null, '+254712345678', 'UG');
    expect(result).toEqual({
      country: 'KE',
      currency: 'KES',
      timezone: 'Africa/Nairobi',
    });
  });

  it('uses device country when chef and phone are unavailable', () => {
    const result = getRegionDefaults(null, null, 'UG');
    expect(result).toEqual({
      country: 'UG',
      currency: 'UGX',
      timezone: 'Africa/Kampala',
    });
  });

  it('falls back to Rwanda when all are unavailable', () => {
    const result = getRegionDefaults(null, null, null);
    expect(result).toEqual({
      country: 'RW',
      currency: 'RWF',
      timezone: 'Africa/Kigali',
    });
  });

  it('handles lowercase device country', () => {
    const result = getRegionDefaults(null, null, 'tz');
    expect(result.country).toBe('TZ');
    expect(result.currency).toBe('TZS');
  });
});

describe('countryFromPhone (every dial code in src/data/countries.ts)', () => {
  it('knows codes outside the old hard-coded list', () => {
    expect(countryFromPhone('+212612345678')).toBe('MA');
    expect(countryFromPhone('+243812345678')).toBe('CD');
    expect(countryFromPhone('+3227123456')).toBe('BE');
  });

  it('prefers the longest dial code (+1684 American Samoa over +1)', () => {
    expect(countryFromPhone('+16846331234')).toBe('AS');
    expect(countryFromPhone('+15551234567')).toBe('US');
  });

  it('is null for a missing or unknown number', () => {
    expect(countryFromPhone(null)).toBeNull();
    expect(countryFromPhone('')).toBeNull();
    expect(countryFromPhone('+999123456789')).toBeNull();
  });
});

describe('getRegionDefaults: the phone wins over the device', () => {
  it('keeps Rwanda for a +250 number on a Kenyan device', () => {
    expect(getRegionDefaults(null, '+250788123456', 'KE').country).toBe('RW');
  });

  it('uses the device only when the phone code is unknown', () => {
    expect(getRegionDefaults(null, '+999123456789', 'UG').country).toBe('UG');
  });
});
