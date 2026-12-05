/**
 * Synthetic, non-functional tokens for scanner tests.
 *
 * Every provider prefix is split and re-joined at runtime, and the bodies are
 * generated, so no provider-shaped secret ever appears in this repository's
 * source (which keeps GitHub push protection and other scanners quiet).
 */

const ALPHANUMERIC = 'q7Wm2Xc9Rb4Tz6Kp1Vn8Ls3Hd5Gf0Jy';
const UPPER_ALPHANUMERIC = 'QWMXCRBTZKPVNLSHDGFJY234567';

function prefix(...parts: string[]): string {
  return parts.join('');
}

/** Deterministic pseudo-random filler drawn from `alphabet`. */
export function filler(length: number, alphabet: string = ALPHANUMERIC): string {
  let output = '';
  for (let i = 0; output.length < length; i++) {
    output += alphabet.charAt((i * 7 + Math.floor(i / alphabet.length)) % alphabet.length);
  }
  return output;
}

export const tokens = {
  awsAccessKeyId: (): string => prefix('AK', 'IA') + filler(16, UPPER_ALPHANUMERIC),
  awsSecretAccessKey: (): string => filler(40, `${ALPHANUMERIC}/+`),
  githubToken: (): string => prefix('gh', 'p_') + filler(36),
  githubFineGrainedToken: (): string => prefix('github', '_pat_') + filler(82, `${ALPHANUMERIC}_`),
  stripeSecretKey: (): string => prefix('sk', '_li', 've_') + filler(24),
  slackToken: (): string => `${prefix('xo', 'xb-')}${filler(12, '0123456789')}-${filler(24)}`,
  googleApiKey: (): string => prefix('AI', 'za') + filler(35),
  npmToken: (): string => prefix('np', 'm_') + filler(36),
  privateKeyHeader: (): string => prefix('-----BEGIN', ' RSA', ' PRIV', 'ATE KEY-----'),
  /** A high-entropy value with no provider prefix, for the generic rule. */
  genericSecret: (): string => prefix('Zx9fQ2mL', '7vB4nR8t', 'K1wY6pC3'),
};
