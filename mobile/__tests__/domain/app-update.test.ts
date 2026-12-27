import {
  parseAppVersion,
  showUpdateBanner,
  updatePrompt,
  versionBelow,
  type VersionRules,
} from '@/domain/rules/app-update';

const rules = (min: string | null, recommended: string | null): VersionRules => ({
  minAppVersion: min,
  recommendedAppVersion: recommended,
});

describe('parseAppVersion', () => {
  it('reads plain version numbers', () => {
    expect(parseAppVersion('1.0.1')).toEqual([1, 0, 1]);
    expect(parseAppVersion(' 2 ')).toEqual([2]);
    expect(parseAppVersion('1.2.3.4')).toEqual([1, 2, 3, 4]);
  });

  it('refuses anything else', () => {
    expect(parseAppVersion('1.2.3.4.5')).toBeNull();
    expect(parseAppVersion('v1.0')).toBeNull();
    expect(parseAppVersion('1.0.1-beta')).toBeNull();
    expect(parseAppVersion('')).toBeNull();
    expect(parseAppVersion(null)).toBeNull();
    expect(parseAppVersion(undefined)).toBeNull();
  });
});

describe('versionBelow', () => {
  it('compares group by group, missing groups as 0', () => {
    expect(versionBelow([1, 0, 0], [1, 0, 1])).toBe(true);
    expect(versionBelow([1, 0, 1], [1, 0, 1])).toBe(false);
    expect(versionBelow([1, 0], [1, 0, 0])).toBe(false);
    expect(versionBelow([1, 0], [1, 0, 0, 1])).toBe(true);
    expect(versionBelow([1, 10], [1, 9, 9])).toBe(false);
    expect(versionBelow([2], [1, 99])).toBe(false);
  });
});

describe('updatePrompt', () => {
  it('requires an update below the minimum when the rules were fetched now', () => {
    expect(updatePrompt('1.0.1', rules('1.0.2', null), true)).toBe('required');
  });

  it('only shows the banner below the minimum when the rules are cached (offline)', () => {
    expect(updatePrompt('1.0.1', rules('1.0.2', null), false)).toBe('recommended');
  });

  it('recommends an update below the recommended version', () => {
    expect(updatePrompt('1.0.1', rules('1.0.0', '1.0.2'), true)).toBe('recommended');
    expect(updatePrompt('1.0.1', rules(null, '1.1'), true)).toBe('recommended');
  });

  it('shows nothing at or above both versions', () => {
    expect(updatePrompt('1.0.2', rules('1.0.2', '1.0.2'), true)).toBe('none');
    expect(updatePrompt('1.1.0', rules('1.0.2', null), true)).toBe('none');
    expect(updatePrompt('1.0.1', rules(null, null), true)).toBe('none');
  });

  it('never blocks without rules or with an unreadable version', () => {
    expect(updatePrompt('1.0.1', null, false)).toBe('none');
    expect(updatePrompt('', rules('9.0', '9.0'), true)).toBe('none');
    expect(updatePrompt(undefined, rules('9.0', null), true)).toBe('none');
    expect(updatePrompt('1.0.1', rules('not-a-version', null), true)).toBe('none');
  });

  it('requires an update when the server refuses this version (426)', () => {
    expect(updatePrompt('1.0.1', null, false, true)).toBe('required');
    expect(updatePrompt(undefined, null, false, true)).toBe('required');
  });
});

describe('showUpdateBanner', () => {
  it('shows a recommended update until the chef hides it for that version', () => {
    const r = rules(null, '1.0.2');
    expect(showUpdateBanner('recommended', r, null)).toBe(true);
    expect(showUpdateBanner('recommended', r, '1.0.2')).toBe(false);
  });

  it('shows again for a newer recommended version', () => {
    expect(showUpdateBanner('recommended', rules(null, '1.0.3'), '1.0.2')).toBe(true);
  });

  it('is not shown for "none" or "required"', () => {
    expect(showUpdateBanner('none', rules(null, '1.0.2'), null)).toBe(false);
    expect(showUpdateBanner('required', rules('1.0.2', null), null)).toBe(false);
  });
});
