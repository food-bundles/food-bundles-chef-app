import { request } from './http-client';

// ── Request / response DTOs ─────────────────────────────────────────────────

export interface OtpRequestBody {
  phone_number: string;
}

export interface OtpRequestResponse {
  message: string;
  expires_in_seconds: number;
  /** Where the code went (older servers omit it: SMS). */
  channels?: ('sms' | 'email')[];
}

export interface OtpVerifyBody {
  phone_number: string;
  code: string;
}

export interface TokenResponse {
  access_token: string;
  /**
   * Every chef server so far sends it; one that leaves it out still signs the chef in, and the
   * session then ends when the access token expires (security hardening S9).
   */
  refresh_token?: string;
  token_type: string;
  /**
   * True only on the sign-in that created the account (device bug B1), told after a correct
   * code so the number's registration is never revealed before it. Older servers omit it.
   */
  is_new_account?: boolean;
}

export interface RefreshBody {
  refresh_token: string;
}

export interface ChefProfile {
  id: string;
  phone_number: string;
  name: string | null;
  email: string | null;
  preferred_locale: string;
  /** The language the chef chose; null until chosen (onboarding asks once). */
  language: string | null;
  country: string | null;
  tin: string | null;
  restaurant_id: string | null;
  restaurant_name: string | null;
  onboarding_completed_at: string | null;
  /** Chef photo URL (round 3); null = show the initial. Older servers omit it. */
  photo_url?: string | null;
  /** When the one-time AI notice was accepted; null = not yet. Older servers omit it. */
  ai_disclosure_accepted_at?: string | null;
  expo_push_token: string | null;
  created_at: string;
  updated_at: string;
}

export interface PushTokenBody {
  token: string;
}

export interface ProfileUpdateBody {
  name?: string | null;
  email?: string | null;
  preferred_locale?: string | null;
  language?: 'en' | 'fr' | 'rw';
  country?: string | null;
  tin?: string | null;
  restaurant_id?: string | null;
  restaurant_name?: string | null;
  onboarding_completed_at?: string | null;
  /** Recorded once by the server; later values are ignored. */
  ai_disclosure_accepted_at?: string;
}

export interface LocaleDefaultsResponse {
  country: string;
  currency: string;
  timezone: string;
  needs_timezone_confirmation: boolean;
}

// ── API calls ───────────────────────────────────────────────────────────────

/**
 * Request an OTP to be sent via SMS to the given phone number.
 * Rate-limited: 5 requests per 15 minutes per IP.
 */
export function requestOtp(body: OtpRequestBody): Promise<OtpRequestResponse> {
  return request<OtpRequestResponse>('/auth/otp/request', {
    method: 'POST',
    body,
    skipAuth: true,
  });
}

/**
 * Verify a 6-digit OTP. Returns access + refresh tokens on success.
 * Rate-limited: 10 requests per 15 minutes per IP.
 */
export function verifyOtp(body: OtpVerifyBody): Promise<TokenResponse> {
  return request<TokenResponse>('/auth/otp/verify', {
    method: 'POST',
    body,
    skipAuth: true,
  });
}

/**
 * Exchange a refresh token for new access + refresh tokens.
 * Rate-limited: 30 requests per minute.
 * skipRefresh=true prevents infinite recursion if this call returns 401.
 */
export function refreshToken(body: RefreshBody): Promise<TokenResponse> {
  return request<TokenResponse>('/auth/token/refresh', {
    method: 'POST',
    body,
    skipAuth: true,
    skipRefresh: true,
  });
}

/**
 * End the sign-in of the given refresh token on the server: its refresh and access tokens
 * stop working at once (security hardening S3). The caller clears the phone either way.
 * @param signal Aborts the call (the sign-out button does not wait long for a slow network).
 */
export function logout(body: RefreshBody, signal?: AbortSignal): Promise<void> {
  return request<void>('/auth/logout', {
    method: 'POST',
    body,
    skipRefresh: true,
    signal,
  });
}

/**
 * Fetch the authenticated chef's profile. Used after login to populate session.
 */
export function getMe(): Promise<ChefProfile> {
  return request<ChefProfile>('/auth/me');
}

/**
 * Register or update the Expo push token for the authenticated chef.
 */
export function registerPushToken(body: PushTokenBody): Promise<void> {
  return request<void>('/auth/me/push-token', {
    method: 'PUT',
    body,
  });
}

/**
 * Update the authenticated chef's profile (name, email, locale).
 */
export function updateProfile(body: ProfileUpdateBody): Promise<ChefProfile> {
  return request<ChefProfile>('/auth/me', {
    method: 'PATCH',
    body,
  });
}

/**
 * Get suggested country, currency and timezone from the chef's phone number (Phase 3).
 * Returns null if the country is not supported.
 */
export function getLocaleDefaults(): Promise<LocaleDefaultsResponse | null> {
  return request<LocaleDefaultsResponse | null>('/auth/me/locale-defaults');
}
