// Environment variables of infra-diagrams: INFRA_DIAGRAMS_<NAME> (e.g. INFRA_DIAGRAMS_ASSET_LIBRARY, INFRA_DIAGRAMS_PNG,
// INFRA_DIAGRAMS_CHROME_NO_SANDBOX). For existing setups the former names ISO_<NAME> are still read as a fallback;
// the new name wins when both are set (also when it is set to an empty string).
export const ENV_PREFIX = 'INFRA_DIAGRAMS_';
export const ENV_LEGACY_PREFIX = 'ISO_';

// value of INFRA_DIAGRAMS_<name>, else of ISO_<name>, else undefined
export const envVar = (name, env = process.env) => env[ENV_PREFIX + name] ?? env[ENV_LEGACY_PREFIX + name];

// both names of a variable, e.g. to remove or override it for a child process
export const envNames = name => [ENV_PREFIX + name, ENV_LEGACY_PREFIX + name];
