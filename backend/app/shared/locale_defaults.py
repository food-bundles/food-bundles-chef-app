"""
Country-based defaults for currency and timezone (Phase 3).

Derived from the phone country code at sign-up to prefill kitchen creation.
Currency is fixed after kitchen creation, so getting it right at setup matters.
"""

from __future__ import annotations

from typing import NamedTuple

import phonenumbers


class LocaleDefaults(NamedTuple):
    """Auto-detected defaults from a phone number's country code."""

    country: str  # ISO 3166-1 alpha-2
    currency: str  # ISO 4217
    timezone: str  # IANA zone
    needs_timezone_confirmation: bool  # True for countries with multiple zones


# Primary mappings: country -> (currency, default timezone, multi-zone)
# Timezone: capital's zone for multi-zone countries
_COUNTRY_DEFAULTS: dict[str, tuple[str, str, bool]] = {
    # East Africa
    "RW": ("RWF", "Africa/Kigali", False),
    "KE": ("KES", "Africa/Nairobi", False),
    "UG": ("UGX", "Africa/Kampala", False),
    "TZ": ("TZS", "Africa/Dar_es_Salaam", False),
    "BI": ("BIF", "Africa/Bujumbura", False),
    "ET": ("ETB", "Africa/Addis_Ababa", False),
    "SO": ("SOS", "Africa/Mogadishu", False),
    
    # West Africa
    "NG": ("NGN", "Africa/Lagos", False),
    "GH": ("GHS", "Africa/Accra", False),
    "CI": ("XOF", "Africa/Abidjan", False),
    "SN": ("XOF", "Africa/Dakar", False),
    
    # Southern Africa
    "ZA": ("ZAR", "Africa/Johannesburg", False),
    "ZW": ("ZWL", "Africa/Harare", False),
    "ZM": ("ZMW", "Africa/Lusaka", False),
    "MW": ("MWK", "Africa/Blantyre", False),
    
    # North America (US: multi-zone)
    "US": ("USD", "America/New_York", True),
    "CA": ("CAD", "America/Toronto", True),
    
    # Europe
    "GB": ("GBP", "Europe/London", False),
    "FR": ("EUR", "Europe/Paris", False),
    "DE": ("EUR", "Europe/Berlin", False),
    "IT": ("EUR", "Europe/Rome", False),
    "ES": ("EUR", "Europe/Madrid", False),
    "BE": ("EUR", "Europe/Brussels", False),
    "NL": ("EUR", "Europe/Amsterdam", False),
    
    # Asia
    "IN": ("INR", "Asia/Kolkata", False),
    "CN": ("CNY", "Asia/Shanghai", False),
    "JP": ("JPY", "Asia/Tokyo", False),
    "SG": ("SGD", "Asia/Singapore", False),
    "AE": ("AED", "Asia/Dubai", False),
}


def get_locale_defaults_from_phone(phone_number: str) -> LocaleDefaults | None:
    """
    Extract country, currency and timezone defaults from an E.164 phone number.
    
    Args:
        phone_number: E.164 formatted phone with country code, e.g. "+250788123456"
    
    Returns:
        LocaleDefaults if the country is recognized and supported, None otherwise.
        
    Example:
        >>> get_locale_defaults_from_phone("+250788123456")
        LocaleDefaults(country='RW', currency='RWF', timezone='Africa/Kigali', needs_timezone_confirmation=False)
        
        >>> get_locale_defaults_from_phone("+12125551234")
        LocaleDefaults(country='US', currency='USD', timezone='America/New_York', needs_timezone_confirmation=True)
    """
    try:
        parsed = phonenumbers.parse(phone_number, None)
        if not phonenumbers.is_valid_number(parsed):
            return None
        
        country = phonenumbers.region_code_for_number(parsed)
        if not country or country == "ZZ":  # ZZ = unknown region
            return None
        
        # Look up defaults
        defaults = _COUNTRY_DEFAULTS.get(country)
        if not defaults:
            # Unsupported country - no defaults available
            return None
        
        currency, timezone, multi_zone = defaults
        return LocaleDefaults(
            country=country,
            currency=currency,
            timezone=timezone,
            needs_timezone_confirmation=multi_zone,
        )
    except phonenumbers.NumberParseException:
        return None


def get_locale_defaults(country_code: str) -> LocaleDefaults | None:
    """
    Get defaults directly from ISO 3166-1 alpha-2 country code.
    
    Args:
        country_code: Two-letter country code, e.g. "RW", "US"
    
    Returns:
        LocaleDefaults if the country is supported, None otherwise.
    """
    defaults = _COUNTRY_DEFAULTS.get(country_code.upper())
    if not defaults:
        return None
    
    currency, timezone, multi_zone = defaults
    return LocaleDefaults(
        country=country_code.upper(),
        currency=currency,
        timezone=timezone,
        needs_timezone_confirmation=multi_zone,
    )
