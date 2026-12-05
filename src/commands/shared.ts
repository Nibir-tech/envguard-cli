import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs, type ParseArgsConfig } from 'node:util';
import { EnvguardError, UsageError } from '../errors.js';
import type { CliIO } from '../io.js';

export interface Command {
  name: string;
  summary: string;
  help: string;
  /** Run the command and return its exit code. */
  run(argv: string[], io: CliIO): number;
}

type OptionsConfig = NonNullable<ParseArgsConfig['options']>;

type ParsedValues<T extends OptionsConfig> = ReturnType<
  typeof parseArgs<{ args: string[]; options: T; strict: true; allowPositionals: false }>
>['values'];

/** Parse command flags strictly (no positionals, no unknown flags), converting errors to usage errors. */
export function parseCommandArgs<const T extends OptionsConfig>(
  command: string,
  argv: string[],
  options: T,
): ParsedValues<T> {
  try {
    return parseArgs({ args: argv, options, strict: true, allowPositionals: false }).values;
  } catch (error) {
    if (error instanceof Error && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS')) {
      throw new UsageError(error.message.replace(/\. To specify a positional argument[\s\S]*$/, ''), command);
    }
    throw error;
  }
}

/** Return a flag's value, rejecting empty strings such as `--env=`. */
export function optionalPath(value: string | undefined, flag: string, command: string): string | undefined {
  if (value === undefined) return undefined;
  if (value.trim() === '') throw new UsageError(`Option '${flag}' requires a non-empty path`, command);
  return value;
}

/** Read a UTF-8 text file relative to `cwd`, converting common failures to friendly errors. */
export function readTextFile(cwd: string, path: string, notFound: string, hint?: string): string {
  try {
    return readFileSync(resolve(cwd, path), 'utf8');
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    if (code === 'ENOENT') throw new EnvguardError(notFound, hint);
    if (code === 'EISDIR') throw new EnvguardError(`${path} is a directory, not a file`);
    throw error;
  }
}

export function writeJson(io: CliIO, value: unknown): void {
  io.stdout(`${JSON.stringify(value, null, 2)}\n`);
}
