/**
 * Update prompts (security hardening S2): compares this build's version with the minimum and
 * recommended versions the chef server publishes at GET /app/config.
 *
 * Never blocks on a guess: an unreadable version, no config, or a config that was not fetched
 * in this run (cached from an earlier one, e.g. offline) never shows "Update required" by
 * itself. Only a config fetched now, or the server refusing this version (426), does.
 */

/** What the app shows: nothing, a dismissible banner, or the full-screen "Update required". */
export type UpdatePrompt = 'none' | 'recommended' | 'required';

/** The version part of the server's app config (null = not set). */
export interface VersionRules {
  minAppVersion: string | null;
  recommendedAppVersion: string | null;
}

const VERSION = /^\d{1,6}(?:\.\d{1,6}){0,3}$/;

/**
 * `"1.0.1"` → `[1, 0, 1]`. Null when empty or not a plain version number (letters,
 * suffixes such as `-beta`, more than 4 groups), the same rule as the chef server.
 */
export function parseAppVersion(text: string | null | undefined): number[] | null {
  const trimmed = (text ?? '').trim();
  if (!VERSION.test(trimmed)) return null;
  return trimmed.split('.').map(Number);
}

/** Whether `version` is older than `minimum`. Missing groups count as 0 (1.0 = 1.0.0). */
export function versionBelow(version: readonly number[], minimum: readonly number[]): boolean {
  const width = Math.max(version.length, minimum.length);
  for (let i = 0; i < width; i += 1) {
    const a = version[i] ?? 0;
    const b = minimum[i] ?? 0;
    if (a !== b) return a < b;
  }
  return false;
}

/** Whether `current` is older than the version text `rule` (false when either is unreadable). */
function olderThan(current: number[], rule: string | null): boolean {
  const target = parseAppVersion(rule);
  return target !== null && versionBelow(current, target);
}

/**
 * The prompt to show.
 * @param currentVersion This build's version (app config `version`).
 * @param rules The server's rules, or null when none was ever fetched.
 * @param fresh Whether `rules` was fetched from the server in this run (not only cached).
 * @param refusedByServer Whether the server answered 426 (this version is no longer accepted).
 */
export function updatePrompt(
  currentVersion: string | null | undefined,
  rules: VersionRules | null,
  fresh: boolean,
  refusedByServer = false,
): UpdatePrompt {
  if (refusedByServer) return 'required';
  const current = parseAppVersion(currentVersion);
  if (current === null || rules === null) return 'none';
  if (olderThan(current, rules.minAppVersion)) return fresh ? 'required' : 'recommended';
  if (olderThan(current, rules.recommendedAppVersion)) return 'recommended';
  return 'none';
}

/**
 * Whether the "update available" banner shows: a recommended update, unless the chef already
 * hid the banner for this same recommended version (a newer one shows it again).
 */
export function showUpdateBanner(
  prompt: UpdatePrompt,
  rules: VersionRules | null,
  dismissedFor: string | null,
): boolean {
  if (prompt !== 'recommended' || rules === null) return false;
  const target = rules.recommendedAppVersion ?? rules.minAppVersion;
  return target === null || target !== dismissedFor;
}
