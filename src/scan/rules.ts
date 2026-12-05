/**
 * Secret detection rules.
 *
 * Provider rules match well-known token formats. The generic rule matches
 * assignments to secret-sounding names (`api_key = "..."`) and filters the value
 * by shape and entropy to keep false positives low.
 */

export interface SecretRule {
  /** Stable identifier, used in reports and JSON output. */
  id: string;
  /** Human-readable description. */
  description: string;
  /**
   * Global regular expression. When it defines a named group `secret`, only that
   * group is treated (and masked) as the secret; otherwise the whole match is.
   */
  pattern: RegExp;
  /** Extra check applied to the secret text to reduce false positives. */
  validate?: (secret: string) => boolean;
  /** Generic rules are dropped when they overlap a provider-specific finding. */
  generic?: boolean;
}

const PLACEHOLDER_WORDS = [
  'example',
  'placeholder',
  'changeme',
  'change_me',
  'your',
  'xxxx',
  'dummy',
  'sample',
  'redacted',
  'replace',
  'insert',
];

const DOTTED_IDENTIFIER_RE = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/;

/** Shannon entropy of a string, in bits per character. */
export function shannonEntropy(text: string): number {
  if (text === '') return 0;
  const counts = new Map<string, number>();
  for (const char of text) counts.set(char, (counts.get(char) ?? 0) + 1);
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / text.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

/** Heuristic used by the generic rule: does this value look like a real credential? */
export function looksLikeSecretValue(value: string): boolean {
  if (value.length < 16) return false;
  if (!/[0-9]/.test(value) || !/[A-Za-z]/.test(value)) return false;
  if (DOTTED_IDENTIFIER_RE.test(value)) return false;
  const lower = value.toLowerCase();
  if (PLACEHOLDER_WORDS.some((word) => lower.includes(word))) return false;
  return shannonEntropy(value) >= 3.5;
}

export const RULES: readonly SecretRule[] = [
  {
    id: 'aws-access-key-id',
    description: 'AWS access key ID',
    pattern: /\b(?:AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16}(?![A-Za-z0-9])/g,
  },
  {
    id: 'aws-secret-access-key',
    description: 'AWS secret access key',
    pattern:
      /aws_?secret_?(?:access_?)?key["']?\s*(?:=>|:=|=|:)\s*["']?(?<secret>[A-Za-z0-9/+=]{40})(?![A-Za-z0-9/+=])/gi,
  },
  {
    id: 'github-token',
    description: 'GitHub token',
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})(?![A-Za-z0-9_])/g,
  },
  {
    id: 'stripe-secret-key',
    description: 'Stripe secret or restricted key',
    pattern: /\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,247}(?![A-Za-z0-9])/g,
  },
  {
    id: 'slack-token',
    description: 'Slack token',
    pattern: /\bxox[abposr]-[A-Za-z0-9-]{10,250}[A-Za-z0-9](?![A-Za-z0-9-])/g,
  },
  {
    id: 'google-api-key',
    description: 'Google API key',
    pattern: /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g,
  },
  {
    id: 'npm-token',
    description: 'npm access token',
    pattern: /\bnpm_[A-Za-z0-9]{36}(?![A-Za-z0-9])/g,
  },
  {
    id: 'private-key',
    description: 'Private key block',
    pattern: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g,
  },
  {
    id: 'generic-secret',
    description: 'Hard-coded secret assigned to a secret-like name',
    pattern:
      /(?:api[_-]?key|secret|token|passw(?:or)?d|access[_-]?key|auth[_-]?key|private[_-]?key)[A-Za-z0-9_-]{0,24}?["']?\s*(?:=>|:=|=|:)\s*(["'`]?)(?<secret>[A-Za-z0-9_\-+/=.~]{16,256})\1(?![A-Za-z0-9_\-+/=.~])/gi,
    validate: looksLikeSecretValue,
    generic: true,
  },
];
