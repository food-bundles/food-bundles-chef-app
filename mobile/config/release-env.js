/**
 * Release address guard (security hardening S1).
 *
 * A production (store) build must talk only to live servers, over https. app.config.js calls
 * `assertReleaseConfig` whenever Expo or EAS reads the config, so a production build whose chef
 * API, Food Bundles API or privacy policy address is missing, not https, or looks like a test or
 * local address stops before anything is built. `npm run check:release-env` runs the same check
 * on the resolved config.
 *
 * Plain CommonJS because app.config.js runs in Node without a transpiler. The types used by the
 * TypeScript tests are in release-env.d.ts.
 */

/** Looks like a test or local address: never allowed in a production build. */
const NON_LIVE_ADDRESS = /test|localhost|127\.|10\.0\.2\.2|192\.168\./i;

/** The addresses a production build needs, with the build variable each one comes from. */
const RELEASE_ADDRESSES = [
  { name: 'apiBaseUrl', envVar: 'EXPO_PUBLIC_API_BASE_URL' },
  { name: 'fbApiBaseUrl', envVar: 'EXPO_FB_BACKEND_API_BASE_URL' },
  { name: 'privacyPolicyUrl', envVar: 'EXPO_PUBLIC_PRIVACY_POLICY_URL' },
];

const PROBLEM_TEXT = {
  missing: 'is missing',
  not_https: 'is not https',
  test_or_local: 'looks like a test or local address',
};

/**
 * Whether the config is for a production build: `APP_ENV=production`, or the EAS `production`
 * build profile (so a production build is still checked if APP_ENV is ever left out).
 * @param {Readonly<Record<string, string | undefined>>} env
 * @returns {boolean}
 */
function isReleaseBuild(env) {
  return env.APP_ENV === 'production' || env.EAS_BUILD_PROFILE === 'production';
}

/**
 * What is wrong with one address for a production build, or null when it is fine.
 * @param {string | undefined} value
 * @returns {'missing' | 'not_https' | 'test_or_local' | null}
 */
function addressProblem(value) {
  const url = (value ?? '').trim();
  if (url === '') return 'missing';
  if (!url.toLowerCase().startsWith('https://')) return 'not_https';
  if (NON_LIVE_ADDRESS.test(url)) return 'test_or_local';
  return null;
}

/**
 * Scheme and host of an address, for messages: never its path, query or any user:password part.
 * @param {string | undefined} value
 * @returns {string}
 */
function shownAddress(value) {
  const url = (value ?? '').trim();
  const match = /^([a-z][a-z0-9+.-]*:\/\/)?(?:[^/?#@]*@)?([^/?#]*)/i.exec(url);
  return match ? `${match[1] ?? ''}${match[2] ?? ''}` : '';
}

/**
 * Every problem with the production addresses, in a fixed order (empty when all are fine).
 * @param {Partial<Record<'apiBaseUrl' | 'fbApiBaseUrl' | 'privacyPolicyUrl', string>>} addresses
 * @returns {Array<{ name: 'apiBaseUrl' | 'fbApiBaseUrl' | 'privacyPolicyUrl', envVar: string, problem: 'missing' | 'not_https' | 'test_or_local', shown: string }>}
 */
function releaseAddressProblems(addresses) {
  const problems = [];
  for (const { name, envVar } of RELEASE_ADDRESSES) {
    const value = addresses[name];
    const problem = addressProblem(value);
    if (problem) problems.push({ name, envVar, problem, shown: shownAddress(value) });
  }
  return problems;
}

/**
 * The build error for a list of problems: names the variables, never a full address.
 * @param {ReadonlyArray<{ envVar: string, problem: 'missing' | 'not_https' | 'test_or_local', shown: string }>} problems
 * @returns {string}
 */
function describeReleaseProblems(problems) {
  const lines = problems.map(
    ({ envVar, problem, shown }) =>
      `- ${envVar} ${PROBLEM_TEXT[problem]}${shown ? ` (${shown})` : ''}`,
  );
  return [
    'Production build stopped: every address must be a live https address.',
    ...lines,
    'Set the live values in the EAS production environment, then run npm run check:release-env.',
  ].join('\n');
}

/**
 * Throws when this is a production build and any production address has a problem.
 * Does nothing for development and preview builds.
 * @param {Readonly<Record<string, string | undefined>>} env
 * @param {Partial<Record<'apiBaseUrl' | 'fbApiBaseUrl' | 'privacyPolicyUrl', string>>} addresses
 * @returns {void}
 */
function assertReleaseConfig(env, addresses) {
  if (!isReleaseBuild(env)) return;
  const problems = releaseAddressProblems(addresses);
  if (problems.length > 0) throw new Error(describeReleaseProblems(problems));
}

module.exports = {
  NON_LIVE_ADDRESS,
  RELEASE_ADDRESSES,
  addressProblem,
  assertReleaseConfig,
  describeReleaseProblems,
  isReleaseBuild,
  releaseAddressProblems,
  shownAddress,
};
