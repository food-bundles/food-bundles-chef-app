import { useQuery } from '@tanstack/react-query';
import { getLocaleDefaults } from '@/api/auth-api';
import { deviceRegionDefaults } from '@/lib/regions';

export interface LocaleDefaults {
  country: string;
  currency: string;
  timezone: string;
  needsTimezoneConfirmation?: boolean;
  source: 'phone' | 'device' | 'none';
}

/**
 * Get suggested country, currency and timezone for kitchen creation (Phase 3).
 * Priority: phone country code from backend > device locale > none.
 */
export function useLocaleDefaults() {
  // Try to get from phone number via backend
  const { data: phoneDefaults, isLoading } = useQuery({
    queryKey: ['auth', 'locale-defaults'],
    queryFn: getLocaleDefaults,
    staleTime: Infinity, // Phone number doesn't change, cache forever
  });

  // Fall back to device locale
  if (isLoading) {
    return {
      data: null,
      isLoading: true,
    };
  }

  if (phoneDefaults) {
    return {
      data: {
        country: phoneDefaults.country,
        currency: phoneDefaults.currency,
        timezone: phoneDefaults.timezone,
        needsTimezoneConfirmation: phoneDefaults.needs_timezone_confirmation,
        source: 'phone' as const,
      },
      isLoading: false,
    };
  }

  // Fall back to device locale
  const deviceDefaults = deviceRegionDefaults();
  
  if (deviceDefaults.country && deviceDefaults.currency && deviceDefaults.timezone) {
    return {
      data: {
        country: deviceDefaults.country,
        currency: deviceDefaults.currency,
        timezone: deviceDefaults.timezone,
        needsTimezoneConfirmation: false,
        source: 'device' as const,
      },
      isLoading: false,
    };
  }

  // No defaults available
  return {
    data: null,
    isLoading: false,
  };
}
