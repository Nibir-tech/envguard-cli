import { describe, expect, it } from 'vitest';
import { checkEnv } from '../src/check.js';

const EXAMPLE = [
  'NODE_ENV=development # @enum=development,production,test',
  'PORT=3000 # @type=port',
  '# @type=url',
  'DATABASE_URL=',
  'DEBUG= # @type=boolean @optional',
  'API_KEY=',
].join('\n');

const VALID_ENV = ['NODE_ENV=production', 'PORT=8080', 'DATABASE_URL=postgres://db/app', 'API_KEY=abc'].join('\n');

describe('checkEnv', () => {
  it('passes when every required variable is present and valid', () => {
    const result = checkEnv(VALID_ENV, EXAMPLE);
    expect(result).toEqual({
      ok: true,
      issues: [],
      summary: { errors: 0, warnings: 0, documented: 5, defined: 4 },
    });
  });

  it('reports missing required variables at their location in the example file', () => {
    const result = checkEnv('NODE_ENV=production\nPORT=8080\nAPI_KEY=abc', EXAMPLE, {
      envFile: '.env.local',
      exampleFile: 'schema.env',
    });
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      {
        severity: 'error',
        code: 'missing',
        key: 'DATABASE_URL',
        message: 'is required but missing from .env.local',
        file: 'schema.env',
        line: 4,
      },
    ]);
  });

  it('reports empty required values', () => {
    for (const emptyValue of ['API_KEY=', 'API_KEY=""', "API_KEY=''", 'API_KEY= # todo']) {
      const env = VALID_ENV.replace('API_KEY=abc', emptyValue);
      expect(checkEnv(env, EXAMPLE).issues, emptyValue).toEqual([
        { severity: 'error', code: 'empty', key: 'API_KEY', message: 'is required but empty', file: '.env', line: 4 },
      ]);
    }
  });

  it('allows optional variables to be missing or empty but validates them when set', () => {
    expect(checkEnv(VALID_ENV, EXAMPLE).ok).toBe(true);
    expect(checkEnv(`${VALID_ENV}\nDEBUG=`, EXAMPLE).ok).toBe(true);
    expect(checkEnv(`${VALID_ENV}\nDEBUG=yes`, EXAMPLE).ok).toBe(true);

    const invalid = checkEnv(`${VALID_ENV}\nDEBUG=maybe`, EXAMPLE);
    expect(invalid.ok).toBe(false);
    expect(invalid.issues).toMatchObject([{ code: 'invalid_value', key: 'DEBUG', line: 5 }]);
  });

  it('reports values that do not match their type or enum', () => {
    const env = VALID_ENV.replace('NODE_ENV=production', 'NODE_ENV=staging')
      .replace('PORT=8080', 'PORT=http')
      .replace('postgres://db/app', 'db:5432');
    const result = checkEnv(env, EXAMPLE);
    expect(result.issues.map(({ key, code, message }) => ({ key, code, message }))).toEqual([
      { key: 'NODE_ENV', code: 'invalid_value', message: 'has an invalid value: expected one of: development, production, test' },
      { key: 'PORT', code: 'invalid_value', message: 'has an invalid value: expected a port number (1-65535)' },
      {
        key: 'DATABASE_URL',
        code: 'invalid_value',
        message: 'has an invalid value: expected an absolute URL (e.g. https://example.com)',
      },
    ]);
    expect(result.summary.errors).toBe(3);
  });

  it('never includes variable values in the result', () => {
    const value = 'super-secret-value-123';
    const env = ['NODE_ENV', 'PORT', 'DATABASE_URL', 'DEBUG', 'API_KEY', 'EXTRA']
      .map((key) => `${key}=${value}`)
      .join('\n');
    const result = checkEnv(`${env}\nEXTRA=${value}`, EXAMPLE, { strict: true });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(value);
  });

  it('ignores undocumented variables unless strict mode is enabled', () => {
    const env = `${VALID_ENV}\nEXTRA=1`;
    expect(checkEnv(env, EXAMPLE).ok).toBe(true);

    const strict = checkEnv(env, EXAMPLE, { strict: true });
    expect(strict.ok).toBe(false);
    expect(strict.issues).toEqual([
      {
        severity: 'error',
        code: 'undocumented',
        key: 'EXTRA',
        message: 'is not documented in .env.example',
        file: '.env',
        line: 5,
      },
    ]);
  });

  it('warns about duplicate keys without failing and validates the last value', () => {
    const result = checkEnv(`PORT=invalid\n${VALID_ENV}`, EXAMPLE);
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([
      {
        severity: 'warning',
        code: 'duplicate',
        key: 'PORT',
        message: 'is defined 2 times (lines 1, 3); the last one wins',
        file: '.env',
        line: 3,
      },
    ]);
    expect(result.summary).toMatchObject({ errors: 0, warnings: 1 });
  });

  it('warns about duplicate keys in the example file', () => {
    const result = checkEnv(VALID_ENV, `${EXAMPLE}\nAPI_KEY=`);
    expect(result.issues).toMatchObject([{ severity: 'warning', code: 'duplicate', key: 'API_KEY', file: '.env.example' }]);
  });

  it('reports parse errors in either file as errors', () => {
    const result = checkEnv(`${VALID_ENV}\nnot a valid line`, `${EXAMPLE}\nOPEN="unterminated`);
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      {
        severity: 'error',
        code: 'parse_error',
        message: 'Unterminated double-quoted value for OPEN',
        file: '.env.example',
        line: 7,
      },
      { severity: 'error', code: 'parse_error', message: 'Invalid line: expected KEY=VALUE', file: '.env', line: 5 },
    ]);
  });

  it('reports invalid schema annotations as errors', () => {
    const result = checkEnv('A=1', 'A= # @type=nuber');
    expect(result.ok).toBe(false);
    expect(result.issues).toMatchObject([{ code: 'schema_error', key: 'A', file: '.env.example', line: 1 }]);
  });

  it('treats an empty example file as documenting nothing', () => {
    expect(checkEnv('A=1', '').ok).toBe(true);
    expect(checkEnv('A=1', '', { strict: true }).issues).toMatchObject([{ code: 'undocumented', key: 'A' }]);
  });
});
