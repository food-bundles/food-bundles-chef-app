/**
 * Types for release-env.js, the production address guard (plain CommonJS so app.config.js can
 * load it in Node without a transpiler).
 */

/** The addresses a production build needs. */
export type ReleaseAddressName = 'apiBaseUrl' | 'fbApiBaseUrl' | 'privacyPolicyUrl';

/** Why an address is refused for a production build. */
export type ReleaseAddressProblemKind = 'missing' | 'not_https' | 'test_or_local';

/** One refused address: the variable to fix and what is wrong (scheme and host only). */
export interface ReleaseAddressProblem {
  name: ReleaseAddressName;
  envVar: string;
  problem: ReleaseAddressProblemKind;
  shown: string;
}

/** The resolved addresses of a build (any may be missing). */
export type ReleaseAddresses = Partial<Record<ReleaseAddressName, string>>;

/** Build-time environment variables. */
export type BuildEnv = Readonly<Record<string, string | undefined>>;

/** Looks like a test or local address. */
export declare const NON_LIVE_ADDRESS: RegExp;

/** Each production address with the build variable it comes from. */
export declare const RELEASE_ADDRESSES: readonly {
  name: ReleaseAddressName;
  envVar: string;
}[];

/** Whether the config is for a production build (APP_ENV or the EAS profile). */
export declare function isReleaseBuild(env: BuildEnv): boolean;

/** What is wrong with one address for a production build, or null when it is fine. */
export declare function addressProblem(value: string | undefined): ReleaseAddressProblemKind | null;

/** Scheme and host of an address, without its path, query or credentials. */
export declare function shownAddress(value: string | undefined): string;

/** Every problem with the production addresses (empty when all are fine). */
export declare function releaseAddressProblems(
  addresses: ReleaseAddresses,
): ReleaseAddressProblem[];

/** The build error text for a list of problems. */
export declare function describeReleaseProblems(
  problems: readonly Pick<ReleaseAddressProblem, 'envVar' | 'problem' | 'shown'>[],
): string;

/** Throws when this is a production build and any production address has a problem. */
export declare function assertReleaseConfig(env: BuildEnv, addresses: ReleaseAddresses): void;
