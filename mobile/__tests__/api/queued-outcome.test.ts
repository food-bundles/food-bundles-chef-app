import { queuedOutcome } from '@/services/sync/queued-outcome';

describe('queuedOutcome', () => {
  it('is synced when the change left the queue', () => {
    expect(queuedOutcome(undefined)).toBe('synced');
  });

  it('is queued while waiting or after a lost connection', () => {
    expect(queuedOutcome({ status: 'pending', lastError: undefined })).toBe('queued');
    expect(queuedOutcome({ status: 'syncing', lastError: undefined })).toBe('queued');
    expect(queuedOutcome({ status: 'failed', lastError: 'network_error' })).toBe('queued');
  });

  it('is failed when the server refused it', () => {
    expect(
      queuedOutcome({ status: 'failed', lastError: 'This stock item id is already used.' }),
    ).toBe('failed');
    expect(queuedOutcome({ status: 'conflict', lastError: 'conflict' })).toBe('failed');
  });
});
