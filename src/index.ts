/**
 * Programmatic API for envguard-cli. The `envguard` binary is built on these functions.
 */
export { checkEnv } from './check.js';
export type { CheckIssue, CheckOptions, CheckResult, CheckSummary, IssueCode, Severity } from './check.js';
export { EnvguardError, UsageError } from './errors.js';
export { inferType } from './infer.js';
export { generateExample } from './init.js';
export type { GenerateOptions, GenerateResult } from './init.js';
export type { CliIO } from './io.js';
export { findDuplicateKeys, parseEnv, toEntryMap } from './parser.js';
export type { EnvEntry, ParseIssue, ParseResult, QuoteStyle } from './parser.js';
export { run } from './run.js';
export { maskSecret } from './scan/mask.js';
export { RULES } from './scan/rules.js';
export type { SecretRule } from './scan/rules.js';
export { ALWAYS_SKIPPED_DIRECTORIES, IGNORE_MARKER, scanPath, scanText } from './scan/scanner.js';
export type { Finding, ScanOptions, ScanResult } from './scan/scanner.js';
export { schemaFromEntry, validateValue, VALUE_TYPES } from './schema.js';
export type { ValueType, VariableSchema } from './schema.js';
export { getVersion } from './version.js';
