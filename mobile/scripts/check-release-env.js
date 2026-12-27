#!/usr/bin/env node
/**
 * npm run check:release-env
 *
 * Resolves the app config the way a production build does (the eas.json `production` profile
 * env over the current environment, with APP_ENV=production), then runs the release address
 * check from config/release-env.js on the resolved addresses. Exits 1 and lists the problems
 * when an address is missing, not https, or a test or local address.
 *
 * It reads no .env file, like EAS (see .easignore). To check the values stored in EAS, run it
 * with those variables set in the shell, or with a file: `node --env-file=<file>
 * scripts/check-release-env.js`. Prints only scheme and host of each address.
 */
const fs = require('node:fs');
const path = require('node:path');
const {
  describeReleaseProblems,
  releaseAddressProblems,
  shownAddress,
} = require('../config/release-env');

const root = path.resolve(__dirname, '..');

/** The env of an eas.json build profile, following `extends`. */
function profileEnv(easJson, name, seen = new Set()) {
  const profile = easJson.build && easJson.build[name];
  if (!profile || seen.has(name)) return {};
  seen.add(name);
  const base =
    typeof profile.extends === 'string' ? profileEnv(easJson, profile.extends, seen) : {};
  return { ...base, ...(profile.env || {}) };
}

function main() {
  const easJson = JSON.parse(fs.readFileSync(path.join(root, 'eas.json'), 'utf8'));
  Object.assign(process.env, profileEnv(easJson, 'production'), { APP_ENV: 'production' });

  let config;
  try {
    // app.config.js runs the same check and throws on the first load.
    config = require(path.join(root, 'app.config.js'));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  const expo = (config && config.expo) || {};
  const extra = expo.extra || {};
  const addresses = {
    apiBaseUrl: extra.apiBaseUrl,
    fbApiBaseUrl: extra.fbApiBaseUrl,
    privacyPolicyUrl: extra.privacyPolicyUrl,
  };
  const problems = releaseAddressProblems(addresses);
  if (problems.length > 0) {
    console.error(describeReleaseProblems(problems));
    process.exit(1);
  }
  console.log(`Release addresses OK for version ${expo.version}:`);
  for (const [name, value] of Object.entries(addresses)) {
    console.log(`- ${name}: ${shownAddress(value)}`);
  }
}

main();
