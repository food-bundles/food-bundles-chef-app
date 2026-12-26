import { describe, it, expect, jest } from '@jest/globals';
import { ApiError } from '@/api/errors';
import {
  flushPendingOnce,
  isRetryableSaveError,
  mergePendingProfile,
  retryWithDelays,
  type FlushDeps,
  type PendingProfile,
  type ProfileSaveStatus,
} from '@/features/authentication/profile-sync';

jest.mock('@/api/auth-api', () => ({ updateProfile: jest.fn() }));
jest.mock('@/store/session-store', () => ({
  useSessionStore: { getState: () => ({ chef: { id: 'chef-1' } }) },
}));

const offline = () => new ApiError('transport', 'offline');

describe('mergePendingProfile', () => {
  it('keeps earlier fields and lets a newer value win', () => {
    const first = mergePendingProfile(null, 'chef-1', { language: 'fr' });
    const merged = mergePendingProfile(first, 'chef-1', {
      language: 'rw',
      onboarding_completed_at: '2026-12-26T08:00:00.000Z',
    });
    expect(merged).toEqual({
      chefId: 'chef-1',
      patch: { language: 'rw', onboarding_completed_at: '2026-12-26T08:00:00.000Z' },
    });
  });

  it("drops another chef's change instead of merging it", () => {
    const other = mergePendingProfile(null, 'chef-2', { language: 'fr' });
    expect(mergePendingProfile(other, 'chef-1', { language: 'en' })).toEqual({
      chefId: 'chef-1',
      patch: { language: 'en' },
    });
  });
});

describe('isRetryableSaveError', () => {
  it('retries no connection, server errors and rate limits only', () => {
    expect(isRetryableSaveError(offline())).toBe(true);
    expect(isRetryableSaveError(new ApiError('server', 'down'))).toBe(true);
    expect(isRetryableSaveError(new ApiError('rate_limit', 'busy'))).toBe(true);
    expect(isRetryableSaveError(new ApiError('validation', 'bad'))).toBe(false);
    expect(isRetryableSaveError(new ApiError('auth', 'expired'))).toBe(false);
    expect(isRetryableSaveError(new Error('other'))).toBe(false);
  });
});

describe('retryWithDelays', () => {
  it('tries again after each delay until the task succeeds', async () => {
    const waits: number[] = [];
    let calls = 0;
    const result = await retryWithDelays(
      async () => {
        calls += 1;
        if (calls < 3) throw offline();
        return 'saved';
      },
      {
        delaysMs: [2_000, 5_000, 15_000],
        isRetryable: isRetryableSaveError,
        sleep: async (ms) => {
          waits.push(ms);
        },
      },
    );
    expect(result).toBe('saved');
    expect(calls).toBe(3);
    expect(waits).toEqual([2_000, 5_000]);
  });

  it('stops at once on an error that cannot succeed later', async () => {
    let calls = 0;
    await expect(
      retryWithDelays(
        async () => {
          calls += 1;
          throw new ApiError('validation', 'bad');
        },
        { delaysMs: [1, 1], isRetryable: isRetryableSaveError, sleep: async () => undefined },
      ),
    ).rejects.toMatchObject({ kind: 'validation' });
    expect(calls).toBe(1);
  });

  it('throws the last error after the last retry', async () => {
    let calls = 0;
    await expect(
      retryWithDelays(
        async () => {
          calls += 1;
          throw offline();
        },
        { delaysMs: [1, 1], isRetryable: isRetryableSaveError, sleep: async () => undefined },
      ),
    ).rejects.toMatchObject({ kind: 'transport' });
    expect(calls).toBe(3);
  });
});

/** In-memory flush dependencies: `failures` sends fail with no connection, then they succeed. */
function fakeDeps(initial: PendingProfile | null, failures: number, chefId = 'chef-1') {
  let pending = initial;
  let remainingFailures = failures;
  const statuses: ProfileSaveStatus[] = [];
  const sent: unknown[] = [];
  const deps: FlushDeps = {
    send: async (patch) => {
      sent.push(patch);
      if (remainingFailures > 0) {
        remainingFailures -= 1;
        throw offline();
      }
      return {};
    },
    currentChefId: () => chefId,
    read: async () => pending,
    clear: async () => {
      pending = null;
    },
    setStatus: (status) => statuses.push(status),
    retry: { delaysMs: [1, 1, 1], sleep: async () => undefined },
  };
  return {
    deps,
    statuses,
    sent,
    pending: () => pending,
    replacePending: (next: PendingProfile) => {
      pending = next;
    },
  };
}

const languageChange: PendingProfile = {
  chefId: 'chef-1',
  patch: { language: 'fr', onboarding_completed_at: '2026-12-26T08:00:00.000Z' },
};

describe('flushPendingOnce (background save of onboarding answers)', () => {
  it('retries a save that fails while offline and clears it once the server accepts it', async () => {
    const fake = fakeDeps(languageChange, 2);
    await expect(flushPendingOnce(fake.deps)).resolves.toBe(false);
    expect(fake.sent).toHaveLength(3);
    expect(fake.pending()).toBeNull();
    expect(fake.statuses).toEqual(['saving', 'idle']);
  });

  it('keeps the change on the phone and reports "failed" when every retry fails', async () => {
    const fake = fakeDeps(languageChange, 10);
    await flushPendingOnce(fake.deps);
    expect(fake.sent).toHaveLength(4);
    expect(fake.pending()).toEqual(languageChange);
    expect(fake.statuses).toEqual(['saving', 'failed']);
  });

  it("never sends another chef's change with this session", async () => {
    const fake = fakeDeps({ chefId: 'chef-2', patch: { language: 'rw' } }, 0);
    await flushPendingOnce(fake.deps);
    expect(fake.sent).toHaveLength(0);
    expect(fake.pending()).toBeNull();
    expect(fake.statuses).toEqual(['idle']);
  });

  it('asks for another round when a newer change arrived during the save', async () => {
    const fake = fakeDeps(languageChange, 0);
    const newer: PendingProfile = {
      chefId: 'chef-1',
      patch: { ...languageChange.patch, ai_disclosure_accepted_at: '2026-12-26T08:01:00.000Z' },
    };
    const send = fake.deps.send;
    fake.deps.send = async (patch) => {
      const result = await send(patch);
      fake.replacePending(newer);
      return result;
    };
    await expect(flushPendingOnce(fake.deps)).resolves.toBe(true);
    expect(fake.pending()).toEqual(newer);
  });

  it('does nothing when no change is waiting', async () => {
    const fake = fakeDeps(null, 0);
    await expect(flushPendingOnce(fake.deps)).resolves.toBe(false);
    expect(fake.sent).toHaveLength(0);
    expect(fake.statuses).toEqual(['idle']);
  });
});
