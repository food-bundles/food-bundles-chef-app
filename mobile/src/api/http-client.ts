import { appClientHeaders } from '@/lib/app-client';
import { API_BASE_URL, REQUEST_TIMEOUT_MS } from './config';
import { ApiError, responseToApiError, throwToApiError } from './errors';

/**
 * Callbacks the HTTP client calls to read/write tokens.
 * Provided by the session store at app startup.
 */
export interface TokenProvider {
  getAccessToken(): Promise<string | null>;
  getRefreshToken(): Promise<string | null>;
  /** Called with new tokens after a transparent refresh. */
  onTokensRefreshed(accessToken: string, refreshToken: string): Promise<void>;
  /**
   * Called when the server refused the session (the refresh token was rejected, or a freshly
   * refreshed access token was). Never called for a network error: the chef stays signed in.
   */
  onAuthFailure(): Promise<void>;
}

let _tokenProvider: TokenProvider | null = null;

/** Called once at app startup (from session store init). */
export function setTokenProvider(provider: TokenProvider): void {
  _tokenProvider = provider;
}

/** Read the current access token (used by multipart callers that bypass request()). */
export function getAccessToken(): Promise<string | null> {
  return _tokenProvider?.getAccessToken() ?? Promise.resolve(null);
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Skip auth header injection (used by login/OTP endpoints). */
  skipAuth?: boolean;
  /** Skip the transparent 401 refresh retry (used by refresh endpoint itself). */
  skipRefresh?: boolean;
  signal?: AbortSignal;
  /** Server replays the first successful response for a repeated key (no double writes). */
  idempotencyKey?: string;
  /** Sent as X-Request-ID so one call can be traced across app and server logs. */
  requestId?: string;
}

/** Options accepted by write helpers that may be retried (e.g. AI-confirmed actions). */
export interface WriteOptions {
  idempotencyKey?: string;
}

/**
 * Core fetch wrapper. All API calls go through here.
 *
 * - Prepends API_BASE_URL
 * - Sets Content-Type: application/json and Accept: application/json
 * - Sends X-App-Version and X-App-Platform (security hardening S2.4)
 * - Injects Authorization: Bearer <access_token> unless skipAuth
 * - Enforces REQUEST_TIMEOUT_MS via AbortController
 * - On 401 (and !skipRefresh): gets a valid token (one refresh shared by all waiting calls),
 *   then retries once; signs out only when the server refuses the session
 * - Maps all errors to typed ApiError
 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, skipAuth = false, skipRefresh = false, signal, idempotencyKey, requestId } = options;
  const extraHeaders: Record<string, string> = {
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    ...(requestId ? { 'X-Request-ID': requestId } : {}),
  };

  const send = (token: string | null) =>
    executeRequest(path, method, body, token, signal, extraHeaders);

  const accessToken = skipAuth ? null : (await _tokenProvider?.getAccessToken()) ?? null;

  const response = await send(accessToken);

  // Transparent refresh on 401
  if (response.status === 401 && !skipAuth && !skipRefresh && _tokenProvider) {
    return readResponse<T>(await retryAfter401(_tokenProvider, accessToken, send));
  }

  return readResponse<T>(response);
}

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) throw await responseToApiError(response);
  // 204 No Content
  if (response.status === 204) return undefined as unknown as T;
  return (await response.json()) as T;
}

/** What one refresh found out (device bug B1). */
type RefreshOutcome =
  | { kind: 'refreshed'; accessToken: string }
  /** The server refused the refresh token: the session is over (already signed out). */
  | { kind: 'rejected' }
  /** No connection, timeout, 5xx, 429...: the chef stays signed in; the call fails for now. */
  | { kind: 'unavailable'; error: ApiError };

let refreshInFlight: Promise<RefreshOutcome> | null = null;

/**
 * One refresh at a time for the whole app. Before device bug B1 every 401 refreshed on its own:
 * the start gate's two parallel calls sent the same refresh token twice, the server rotated it
 * on the first and refused the second, and the app signed the chef out (so: a new SMS code).
 */
function refreshOnce(provider: TokenProvider): Promise<RefreshOutcome> {
  if (!refreshInFlight) {
    refreshInFlight = runRefresh(provider).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function runRefresh(provider: TokenProvider): Promise<RefreshOutcome> {
  const refreshToken = await provider.getRefreshToken();
  if (!refreshToken) {
    await provider.onAuthFailure();
    return { kind: 'rejected' };
  }
  let refreshed: RefreshAnswer;
  try {
    refreshed = await refreshAccessToken(refreshToken);
  } catch (err) {
    const error = throwToApiError(err);
    if (error.kind === 'auth' || error.kind === 'forbidden') {
      await provider.onAuthFailure();
      return { kind: 'rejected' };
    }
    return { kind: 'unavailable', error };
  }
  try {
    // A server that sends no new refresh token keeps the current one (security hardening S9).
    await provider.onTokensRefreshed(
      refreshed.access_token,
      refreshed.refresh_token ?? refreshToken,
    );
  } catch {
    // Not saved on the phone: the next refresh sends the previous token, which the server
    // accepts once more while the new one was never used. This call goes on with the new one.
  }
  return { kind: 'refreshed', accessToken: refreshed.access_token };
}

function sessionExpired(): ApiError {
  return new ApiError('auth', 'Session expired. Please log in again.', { status: 401 });
}

/**
 * A call was answered 401: send it once more with a valid access token.
 *
 * - Another call refreshed while this one was on its way: use that token (no second refresh).
 * - Otherwise refresh once (shared by every call waiting for it).
 * - The refresh was refused: the session is over (signed out once, in runRefresh).
 * - The refresh could not reach the server: its error is thrown and the chef stays signed in.
 * - A freshly refreshed token is refused too: the session is gone on the server (sign out).
 *
 * Any other answer to the retry (404, 409, 422, 5xx...) is the call's own result: before
 * device bug B1 it signed the chef out as well.
 */
async function retryAfter401(
  provider: TokenProvider,
  usedToken: string | null,
  send: (token: string | null) => Promise<Response>,
): Promise<Response> {
  const current = await provider.getAccessToken();
  if (current && current !== usedToken) {
    const retry = await send(current);
    if (retry.status !== 401) return retry;
  }
  const outcome = await refreshOnce(provider);
  if (outcome.kind === 'rejected') throw sessionExpired();
  if (outcome.kind === 'unavailable') throw outcome.error;
  const retry = await send(outcome.accessToken);
  if (retry.status === 401) {
    await provider.onAuthFailure();
    throw sessionExpired();
  }
  return retry;
}

async function executeRequest(
  path: string,
  method: string,
  body: unknown,
  accessToken: string | null,
  externalSignal?: AbortSignal,
  extraHeaders: Record<string, string> = {}
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  // Combine external signal with our timeout signal
  if (externalSignal) {
    externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...appClientHeaders(),
    ...extraHeaders,
  };
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    return response;
  } catch (err) {
    throw throwToApiError(err);
  } finally {
    clearTimeout(timeoutId);
  }
}

/** The refresh answer; `refresh_token` may be missing from a server that does not rotate it. */
interface RefreshAnswer {
  access_token: string;
  refresh_token?: string;
}

/** Inline token refresh — avoids circular import with auth-api.ts */
async function refreshAccessToken(refreshToken: string): Promise<RefreshAnswer> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE_URL}/auth/token/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...appClientHeaders(),
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
      signal: controller.signal,
    });
    if (!response.ok) throw await responseToApiError(response);
    return (await response.json()) as RefreshAnswer;
  } catch (err) {
    throw err instanceof ApiError ? err : throwToApiError(err);
  } finally {
    clearTimeout(timeoutId);
  }
}
