import { describe, it, expect } from '@jest/globals';
import {
  COMPREHENSIVE_CURRENCY_MAP,
  COMPREHENSIVE_TIMEZONE_MAP,
} from '../comprehensive-country-mappings';
import { COUNTRIES } from '@/data/countries';

describe('comprehensive-country-mappings', () => {
  it('has currency mapping for every country in COUNTRIES', () => {
    const unmappedCountries: string[] = [];
    
    for (const country of COUNTRIES) {
      if (!COMPREHENSIVE_CURRENCY_MAP[country.iso]) {
        unmappedCountries.push(`${country.iso} (${country.name})`);
      }
    }
    
    expect(unmappedCountries).toEqual([]);
  });
  
  it('has timezone mapping for every country in COUNTRIES', () => {
    const unmappedCountries: string[] = [];
    
    for (const country of COUNTRIES) {
      if (!COMPREHENSIVE_TIMEZONE_MAP[country.iso]) {
        unmappedCountries.push(`${country.iso} (${country.name})`);
      }
    }
    
    expect(unmappedCountries).toEqual([]);
  });
  
  it('maps Rwanda correctly', () => {
    expect(COMPREHENSIVE_CURRENCY_MAP.RW).toBe('RWF');
    expect(COMPREHENSIVE_TIMEZONE_MAP.RW).toBe('Africa/Kigali');
  });
  
  it('maps East African countries correctly', () => {
    expect(COMPREHENSIVE_CURRENCY_MAP.KE).toBe('KES');
    expect(COMPREHENSIVE_TIMEZONE_MAP.KE).toBe('Africa/Nairobi');
    
    expect(COMPREHENSIVE_CURRENCY_MAP.UG).toBe('UGX');
    expect(COMPREHENSIVE_TIMEZONE_MAP.UG).toBe('Africa/Kampala');
    
    expect(COMPREHENSIVE_CURRENCY_MAP.TZ).toBe('TZS');
    expect(COMPREHENSIVE_TIMEZONE_MAP.TZ).toBe('Africa/Dar_es_Salaam');
  });
  
  it('maps major international countries correctly', () => {
    expect(COMPREHENSIVE_CURRENCY_MAP.US).toBe('USD');
    expect(COMPREHENSIVE_TIMEZONE_MAP.US).toBe('America/New_York');
    
    expect(COMPREHENSIVE_CURRENCY_MAP.GB).toBe('GBP');
    expect(COMPREHENSIVE_TIMEZONE_MAP.GB).toBe('Europe/London');
    
    expect(COMPREHENSIVE_CURRENCY_MAP.FR).toBe('EUR');
    expect(COMPREHENSIVE_TIMEZONE_MAP.FR).toBe('Europe/Paris');
  });
});
