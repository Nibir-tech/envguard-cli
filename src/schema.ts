import type { EnvEntry } from './parser.js';

/**
 * Inline schema annotations for `.env.example`.
 *
 * Annotations live in comments, either inline after the value or on the comment
 * lines directly above the variable:
 *
 *     PORT=3000 # @type=port
 *
 *     # Primary database connection string.
 *     # @type=url
 *     DATABASE_URL=
 *
 *     SENTRY_DSN= # @type=url @optional
 *     NODE_ENV=development # @enum=development,production,test
 */

export const VALUE_TYPES = ['string', 'number', 'integer', 'boolean', 'url', 'port', 'email', 'json'] as const;

export type ValueType = (typeof VALUE_TYPES)[number];

export interface VariableSchema {
  key: string;
  /** Expected value type (`string` when no `@type` annotation is present). */
  type: ValueType;
  /** `true` when annotated with `@optional`: the variable may be missing or empty. */
  optional: boolean;
  /** Allowed values from an `@enum=a,b,c` annotation. */
  enum?: string[];
  /** 1-based line of the variable in the example file. */
  line: number;
  /** Problems with the annotations themselves, such as an unknown type. */
  problems: string[];
}

const DIRECTIVE_RE = /(?:^|\s)@([A-Za-z][\w-]*)(?:=(\S*))?/g;

const BOOLEAN_VALUES = new Set(['true', 'false', '1', '0', 'yes', 'no', 'on', 'off']);
const NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const INTEGER_RE = /^[+-]?\d+$/;
const URL_RE = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/\S+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValueType(value: string): value is ValueType {
  return (VALUE_TYPES as readonly string[]).includes(value);
}

/** Build the schema for one `.env.example` entry from its comments. */
export function schemaFromEntry(entry: EnvEntry): VariableSchema {
  const schema: VariableSchema = {
    key: entry.key,
    type: 'string',
    optional: false,
    line: entry.line,
    problems: [],
  };
  const comments = [...entry.leadingComments];
  if (entry.inlineComment !== undefined) comments.push(entry.inlineComment);

  for (const comment of comments) {
    for (const match of comment.matchAll(DIRECTIVE_RE)) {
      const name = (match[1] ?? '').toLowerCase();
      const argument = match[2];
      switch (name) {
        case 'type': {
          const type = (argument ?? '').toLowerCase();
          if (type === '') {
            schema.problems.push('@type needs a value, e.g. @type=number');
          } else if (isValueType(type)) {
            schema.type = type;
          } else {
            schema.problems.push(`unknown type "${argument ?? ''}" (expected one of: ${VALUE_TYPES.join(', ')})`);
          }
          break;
        }
        case 'optional':
          schema.optional = true;
          break;
        case 'required':
          schema.optional = false;
          break;
        case 'enum': {
          const values = (argument ?? '')
            .split(',')
            .map((value) => value.trim())
            .filter((value) => value !== '');
          if (values.length === 0) {
            schema.problems.push('@enum needs a comma-separated list, e.g. @enum=development,production');
          } else {
            schema.enum = values;
          }
          break;
        }
        default:
          // Unknown directives are ignored so comments can mention other tools.
          break;
      }
    }
  }
  return schema;
}

/** Human-readable description of what a type expects. */
export function describeType(type: ValueType): string {
  switch (type) {
    case 'string':
      return 'a string';
    case 'number':
      return 'a number';
    case 'integer':
      return 'an integer';
    case 'boolean':
      return 'a boolean (true/false, 1/0, yes/no, on/off)';
    case 'url':
      return 'an absolute URL (e.g. https://example.com)';
    case 'port':
      return 'a port number (1-65535)';
    case 'email':
      return 'an email address';
    case 'json':
      return 'valid JSON';
  }
}

/** Return `true` when `value` satisfies `type`. Empty values are handled by the caller. */
export function matchesType(value: string, type: ValueType): boolean {
  switch (type) {
    case 'string':
      return true;
    case 'number':
      return NUMBER_RE.test(value) && Number.isFinite(Number(value));
    case 'integer':
      return INTEGER_RE.test(value);
    case 'boolean':
      return BOOLEAN_VALUES.has(value.toLowerCase());
    case 'url':
      return isUrl(value);
    case 'port':
      return isPort(value);
    case 'email':
      return EMAIL_RE.test(value);
    case 'json':
      return isJson(value);
  }
}

/**
 * Validate a non-empty value against a schema.
 * Returns a reason string when invalid, or `undefined` when valid.
 */
export function validateValue(value: string, schema: Pick<VariableSchema, 'type' | 'enum'>): string | undefined {
  if (!matchesType(value, schema.type)) return `expected ${describeType(schema.type)}`;
  if (schema.enum && !schema.enum.includes(value)) return `expected one of: ${schema.enum.join(', ')}`;
  return undefined;
}

export function isBooleanWord(value: string): boolean {
  return BOOLEAN_VALUES.has(value.toLowerCase());
}

export function isUrl(value: string): boolean {
  if (!URL_RE.test(value)) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

export function isPort(value: string): boolean {
  if (!/^\d{1,5}$/.test(value)) return false;
  const port = Number(value);
  return port >= 1 && port <= 65535;
}

export function isNumber(value: string): boolean {
  return matchesType(value, 'number');
}

export function isEmail(value: string): boolean {
  return EMAIL_RE.test(value);
}

export function isJson(value: string): boolean {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}
