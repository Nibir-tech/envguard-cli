const MASK = '********';

/**
 * Mask a secret for display. Never returns the full secret, and always uses a
 * fixed-width mask so the output does not reveal the secret's length.
 *
 * - 16+ characters: first 4 and last 2 characters are kept (`abcd********yz`)
 * - 9-15 characters: first 2 characters are kept (`ab********`)
 * - up to 8 characters: fully masked
 */
export function maskSecret(secret: string): string {
  if (secret.length >= 16) return `${secret.slice(0, 4)}${MASK}${secret.slice(-2)}`;
  if (secret.length > 8) return `${secret.slice(0, 2)}${MASK}`;
  return MASK;
}
