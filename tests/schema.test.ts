import { describe, expect, it } from 'vitest';
import { inferType } from '../src/infer.js';
import { parseEnv } from '../src/parser.js';
import { matchesType, schemaFromEntry, validateValue, type ValueType } from '../src/schema.js';

function schemaOf(content: string) {
  const entry = parseEnv(content).entries.at(-1);
  if (!entry) throw new Error('No entry parsed');
  return schemaFromEntry(entry);
}

describe('schemaFromEntry', () => {
  it('defaults to a required string', () => {
    expect(schemaOf('A=')).toEqual({ key: 'A', type: 'string', optional: false, line: 1, problems: [] });
  });

  it('reads inline annotations', () => {
    expect(schemaOf('PORT=3000 # @type=port @optional')).toMatchObject({ type: 'port', optional: true });
  });

  it('reads annotations from the comment lines directly above', () => {
    expect(schemaOf('# Primary database\n# @type=url\nDATABASE_URL=')).toMatchObject({
      key: 'DATABASE_URL',
      type: 'url',
      line: 3,
    });
  });

  it('ignores annotations separated from the variable by a blank line', () => {
    expect(schemaOf('# @type=number\n\nA=')).toMatchObject({ type: 'string' });
  });

  it('is case-insensitive for directive names and type names', () => {
    expect(schemaOf('A= # @Type=NUMBER @OPTIONAL')).toMatchObject({ type: 'number', optional: true });
  });

  it('parses @enum lists', () => {
    expect(schemaOf('NODE_ENV=dev # @enum=development,production,test').enum).toEqual([
      'development',
      'production',
      'test',
    ]);
  });

  it('lets a later @required override @optional', () => {
    expect(schemaOf('# @optional\nA= # @required').optional).toBe(false);
  });

  it('reports unknown types and missing arguments', () => {
    expect(schemaOf('A= # @type=nuber').problems).toEqual([
      'unknown type "nuber" (expected one of: string, number, integer, boolean, url, port, email, json)',
    ]);
    expect(schemaOf('A= # @type=').problems).toEqual(['@type needs a value, e.g. @type=number']);
    expect(schemaOf('A= # @type').problems).toEqual(['@type needs a value, e.g. @type=number']);
    expect(schemaOf('A= # @enum=').problems).toHaveLength(1);
  });

  it('ignores unknown directives and email addresses in comments', () => {
    expect(schemaOf('# Ask admin@example.com before changing\nA= # @deprecated')).toMatchObject({
      type: 'string',
      optional: false,
      problems: [],
    });
  });
});

describe('validateValue', () => {
  const cases: [ValueType, string[], string[]][] = [
    ['string', ['anything', ' spaced '], []],
    ['number', ['0', '42', '-3.14', '+1e3', '.5', '10.', '2E-4'], ['abc', '1,000', '0x10', 'NaN', 'Infinity', '1e', '-']],
    ['integer', ['0', '-12', '+7', '007'], ['1.5', '1e3', 'ten', '']],
    ['boolean', ['true', 'FALSE', '1', '0', 'yes', 'No', 'on', 'OFF'], ['maybe', 'truthy', '2', 'y']],
    [
      'url',
      ['https://example.com', 'http://localhost:3000/path?q=1', 'postgres://u:p@db:5432/app', 'redis://cache:6379'],
      ['example.com', 'localhost:5432', 'http://', 'https://exa mple.com', '/relative/path'],
    ],
    ['port', ['1', '80', '8080', '65535'], ['0', '65536', '80800', '-1', '8080.5', 'http', '']],
    ['email', ['a@b.co', 'first.last+tag@example.org'], ['nope', 'a@b', '@example.com', 'a b@c.com']],
    ['json', ['{"a":1}', '[1,2]', '"text"', 'true', '42', 'null'], ['{a:1}', "{'a':1}", '{', 'undefined']],
  ];

  for (const [type, valid, invalid] of cases) {
    it(`accepts valid ${type} values`, () => {
      for (const value of valid) expect(validateValue(value, { type }), value).toBeUndefined();
    });
    if (invalid.length > 0) {
      it(`rejects invalid ${type} values`, () => {
        for (const value of invalid) expect(validateValue(value, { type }), value).toMatch(/^expected /);
      });
    }
  }

  it('describes the expected type in the reason', () => {
    expect(validateValue('abc', { type: 'port' })).toBe('expected a port number (1-65535)');
    expect(validateValue('abc', { type: 'url' })).toBe('expected an absolute URL (e.g. https://example.com)');
  });

  it('checks @enum values after the type', () => {
    const schema = { type: 'string' as const, enum: ['development', 'production'] };
    expect(validateValue('production', schema)).toBeUndefined();
    expect(validateValue('staging', schema)).toBe('expected one of: development, production');
    expect(validateValue('x', { type: 'number', enum: ['1', '2'] })).toBe('expected a number');
    expect(validateValue('3', { type: 'number', enum: ['1', '2'] })).toBe('expected one of: 1, 2');
  });
});

describe('inferType', () => {
  it.each([
    ['DEBUG', 'true', 'boolean'],
    ['VERBOSE', 'Off', 'boolean'],
    ['PORT', '3000', 'port'],
    ['DB_PORT', '5432', 'port'],
    ['PORT', '99999', 'number'],
    ['TRANSPORT', '3000', 'number'],
    ['WORKERS', '4', 'number'],
    ['ENABLED', '1', 'number'],
    ['RATIO', '0.75', 'number'],
    ['API_URL', 'https://api.example.com/v1', 'url'],
    ['DATABASE_URL', 'postgres://u:p@localhost:5432/db', 'url'],
    ['ADMIN_EMAIL', 'admin@example.com', 'email'],
    ['FLAGS', '{"beta":true}', 'json'],
    ['LIST', '[1,2,3]', 'json'],
  ] as const)('%s=%s is inferred as %s', (key, value, expected) => {
    expect(inferType(key, value)).toBe(expected);
  });

  it.each([
    ['NAME', 'my-app'],
    ['EMPTY', ''],
    ['BRACES', '{not json}'],
    ['HOST', 'localhost:5432'],
  ])('%s=%s gets no annotation', (key, value) => {
    expect(inferType(key, value)).toBeUndefined();
  });

  it('only infers types that accept the value they were inferred from', () => {
    const samples = ['true', 'no', '0', '443', '3.5', '-2', 'https://x.io', 'a@b.io', '{"a":[1]}', '[]', 'text'];
    for (const value of samples) {
      for (const key of ['PORT', 'VALUE']) {
        const type = inferType(key, value);
        if (type !== undefined) expect(matchesType(value, type), `${key}=${value} as ${type}`).toBe(true);
      }
    }
  });
});
