import { isEmail, isJson, isNumber, isPort, isUrl, type ValueType } from './schema.js';

const STRICT_BOOLEAN_WORDS = new Set(['true', 'false', 'yes', 'no', 'on', 'off']);
const PORT_KEY_RE = /(?:^|_)PORT$/i;

/**
 * Guess a schema type from an example value, for `envguard init`.
 * Returns `undefined` for empty values and plain strings (no annotation needed).
 *
 * Every inferred type is guaranteed to accept the value it was inferred from.
 */
export function inferType(key: string, value: string): ValueType | undefined {
  if (value === '') return undefined;
  if (STRICT_BOOLEAN_WORDS.has(value.toLowerCase())) return 'boolean';
  if (PORT_KEY_RE.test(key) && isPort(value)) return 'port';
  if (isNumber(value)) return 'number';
  if (isUrl(value)) return 'url';
  if (isEmail(value)) return 'email';
  if ((value.startsWith('{') || value.startsWith('[')) && isJson(value)) return 'json';
  return undefined;
}
