/**
 * Security hardening S3: signing out ends the sign-in on the server first; without an answer
 * the phone keeps the old refresh token (secure storage only) and sends the sign-out later.
 */
import { ApiError } from '@/api/errors';
import {
  PENDING_REVOKE_MAX_AGE_MS,
  addPendingRevocation,
  endServerSession,
  keepPendingRevocations,
  sendPendingRevocations,
  shouldRetryRevocation,
} from '@/features/authentication/pending-revocations';

const mockStore: Record<string, string> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn((key: string) => Promise.resolve(mockStore[key] ?? null)),
  setItemAsync: jest.fn((key: string, value: string) => {
    mockStore[key] = value;
    return Promise.resolve();
  }),
  deleteItemAsync: jest.fn((key: string) => {
    delete mockStore[key];
    return Promise.resolve();
  }),
}));

const mockLogout = jest.fn<Promise<void>, [{ refresh_token: string }, AbortSignal?]>();
jest.mock('@/api/auth-api', () => ({
  logout: (body: { refresh_token: string }, signal?: AbortSignal) => mockLogout(body, signal),
}));

const KEY = 'fb.chef.pending-revoke.v1';
const NOW = Date.parse('2026-12-26T10:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

function stored(): { token: string; savedAt: number }[] {
  const raw = mockStore[KEY];
  return raw ? (JSON.parse(raw) as { token: string; savedAt: number }[]) : [];
}

const offline = () => new ApiError('transport', 'Network request failed');

beforeEach(() => {
  for (const key of Object.keys(mockStore)) delete mockStore[key];
  mockLogout.mockReset();
});

describe('keepPendingRevocations', () => {
  it('drops entries kept 7 days or more', () => {
    const entries = [
      { token: 'old', savedAt: NOW - PENDING_REVOKE_MAX_AGE_MS },
      { token: 'recent', savedAt: NOW - 6 * DAY },
    ];
    expect(keepPendingRevocations(entries, NOW).map((e) => e.token)).toEqual(['recent']);
  });

  it('keeps one entry per token and at most the 5 newest', () => {
    const entries = [
      { token: 'a', savedAt: NOW - 9000 },
      { token: 'a', savedAt: NOW - 1000 },
      ...['b', 'c', 'd', 'e', 'f'].map((token, i) => ({ token, savedAt: NOW - 8000 + i })),
    ];
    const kept = keepPendingRevocations(entries, NOW);
    expect(kept).toHaveLength(5);
    expect(kept.map((e) => e.token)).toEqual(['c', 'd', 'e', 'f', 'a']);
    expect(kept.find((e) => e.token === 'a')?.savedAt).toBe(NOW - 1000);
  });
});

describe('shouldRetryRevocation', () => {
  it('retries only when the server gave no real answer', () => {
    expect(shouldRetryRevocation(offline())).toBe(true);
    expect(shouldRetryRevocation(new ApiError('server', 'HTTP 503'))).toBe(true);
    expect(shouldRetryRevocation(new ApiError('rate_limit', 'HTTP 429'))).toBe(true);
    expect(shouldRetryRevocation(new Error('boom'))).toBe(true);
    expect(shouldRetryRevocation(new ApiError('validation', 'HTTP 422'))).toBe(false);
    expect(shouldRetryRevocation(new ApiError('auth', 'HTTP 401'))).toBe(false);
  });
});

describe('endServerSession', () => {
  it('sends the sign-out and keeps nothing when the server answers', async () => {
    mockLogout.mockResolvedValueOnce(undefined);
    await endServerSession('refresh-1');
    expect(mockLogout).toHaveBeenCalledWith({ refresh_token: 'refresh-1' }, expect.anything());
    expect(stored()).toEqual([]);
  });

  it('offline: keeps the token in secure storage to send later', async () => {
    mockLogout.mockRejectedValueOnce(offline());
    await endServerSession('refresh-1');
    expect(stored().map((e) => e.token)).toEqual(['refresh-1']);
  });

  it('a token the server refuses is not kept', async () => {
    mockLogout.mockRejectedValueOnce(new ApiError('validation', 'HTTP 422'));
    await endServerSession('refresh-1');
    expect(stored()).toEqual([]);
  });
});

describe('sendPendingRevocations', () => {
  it('sends every kept sign-out and forgets them once the server answered', async () => {
    await addPendingRevocation('refresh-1', NOW - 2 * DAY);
    await addPendingRevocation('refresh-2', NOW - DAY);
    mockLogout.mockResolvedValue(undefined);
    await sendPendingRevocations(NOW);
    expect(mockLogout.mock.calls.map((c) => c[0].refresh_token)).toEqual([
      'refresh-1',
      'refresh-2',
    ]);
    expect(mockStore[KEY]).toBeUndefined();
  });

  it('still offline: keeps them and stops after the first try', async () => {
    await addPendingRevocation('refresh-1', NOW - 2 * DAY);
    await addPendingRevocation('refresh-2', NOW - DAY);
    mockLogout.mockRejectedValue(offline());
    await sendPendingRevocations(NOW);
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(stored().map((e) => e.token)).toEqual(['refresh-1', 'refresh-2']);
  });

  it('drops a sign-out kept 7 days or more without sending it', async () => {
    await addPendingRevocation('refresh-old', NOW - 8 * DAY);
    await sendPendingRevocations(NOW);
    expect(mockLogout).not.toHaveBeenCalled();
    expect(mockStore[KEY]).toBeUndefined();
  });
});
