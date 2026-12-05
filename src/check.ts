import { findDuplicateKeys, parseEnv, toEntryMap, type EnvEntry, type ParseIssue } from './parser.js';
import { schemaFromEntry, validateValue, type VariableSchema } from './schema.js';

export type Severity = 'error' | 'warning';

export type IssueCode =
  | 'parse_error'
  | 'schema_error'
  | 'missing'
  | 'empty'
  | 'invalid_value'
  | 'undocumented'
  | 'duplicate';

export interface CheckIssue {
  severity: Severity;
  code: IssueCode;
  /** Variable the issue is about (absent for file-level problems such as parse errors). */
  key?: string;
  /** Description of the problem. Never contains variable values. */
  message: string;
  /** File the location refers to (the env or example file label). */
  file: string;
  /** 1-based line within `file`, when known. */
  line?: number;
}

export interface CheckOptions {
  /** Report variables defined in the env file but not documented in the example as errors. */
  strict?: boolean;
  /** Label used for the env file in messages. Defaults to `.env`. */
  envFile?: string;
  /** Label used for the example file in messages. Defaults to `.env.example`. */
  exampleFile?: string;
}

export interface CheckSummary {
  errors: number;
  warnings: number;
  /** Number of distinct variables documented in the example file. */
  documented: number;
  /** Number of distinct variables defined in the env file. */
  defined: number;
}

export interface CheckResult {
  ok: boolean;
  issues: CheckIssue[];
  summary: CheckSummary;
}

/** Validate the contents of an env file against the contents of an example file. */
export function checkEnv(envContent: string, exampleContent: string, options: CheckOptions = {}): CheckResult {
  const envFile = options.envFile ?? '.env';
  const exampleFile = options.exampleFile ?? '.env.example';
  const env = parseEnv(envContent);
  const example = parseEnv(exampleContent);
  const issues: CheckIssue[] = [];

  issues.push(...parseIssues(example.errors, exampleFile), ...parseIssues(env.errors, envFile));

  const schemas = new Map<string, VariableSchema>();
  for (const entry of toEntryMap(example.entries).values()) {
    const schema = schemaFromEntry(entry);
    schemas.set(schema.key, schema);
    for (const problem of schema.problems) {
      issues.push({
        severity: 'error',
        code: 'schema_error',
        key: schema.key,
        message: `has an invalid annotation: ${problem}`,
        file: exampleFile,
        line: schema.line,
      });
    }
  }

  const defined = toEntryMap(env.entries);

  for (const schema of schemas.values()) {
    const entry = defined.get(schema.key);
    if (!entry) {
      if (!schema.optional) {
        issues.push({
          severity: 'error',
          code: 'missing',
          key: schema.key,
          message: `is required but missing from ${envFile}`,
          file: exampleFile,
          line: schema.line,
        });
      }
      continue;
    }
    if (entry.value === '') {
      if (!schema.optional) {
        issues.push({
          severity: 'error',
          code: 'empty',
          key: schema.key,
          message: 'is required but empty',
          file: envFile,
          line: entry.line,
        });
      }
      continue;
    }
    const reason = validateValue(entry.value, schema);
    if (reason !== undefined) {
      issues.push({
        severity: 'error',
        code: 'invalid_value',
        key: schema.key,
        message: `has an invalid value: ${reason}`,
        file: envFile,
        line: entry.line,
      });
    }
  }

  if (options.strict) {
    for (const entry of defined.values()) {
      if (!schemas.has(entry.key)) {
        issues.push({
          severity: 'error',
          code: 'undocumented',
          key: entry.key,
          message: `is not documented in ${exampleFile}`,
          file: envFile,
          line: entry.line,
        });
      }
    }
  }

  issues.push(...duplicateIssues(example.entries, exampleFile), ...duplicateIssues(env.entries, envFile));

  const errors = issues.filter((issue) => issue.severity === 'error').length;
  return {
    ok: errors === 0,
    issues,
    summary: {
      errors,
      warnings: issues.length - errors,
      documented: schemas.size,
      defined: defined.size,
    },
  };
}

function parseIssues(errors: readonly ParseIssue[], file: string): CheckIssue[] {
  return errors.map((error) => ({
    severity: 'error',
    code: 'parse_error',
    message: error.message,
    file,
    line: error.line,
  }));
}

function duplicateIssues(entries: readonly EnvEntry[], file: string): CheckIssue[] {
  const issues: CheckIssue[] = [];
  for (const [key, lines] of findDuplicateKeys(entries)) {
    issues.push({
      severity: 'warning',
      code: 'duplicate',
      key,
      message: `is defined ${lines.length} times (lines ${lines.join(', ')}); the last one wins`,
      file,
      line: lines[lines.length - 1],
    });
  }
  return issues;
}
