import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EnvguardError, UsageError } from '../errors.js';
import { generateExample } from '../init.js';
import { createPalette, plural } from '../io.js';
import { optionalPath, parseCommandArgs, readTextFile, type Command } from './shared.js';

const HELP = `Usage: envguard init [options]

Generate a .env.example template from an existing .env file. Every value is
stripped, comments are not copied (they often hold old secrets), and @type
annotations are inferred from the current values. Empty values are marked
@optional, so 'envguard check' passes against the source file.

Options:
  --env <path>      Source env file (default: .env)
  --output <path>   File to write (default: .env.example)
  --force           Overwrite the output file if it already exists
  -h, --help        Show this help

Examples:
  envguard init
  envguard init --env .env.local --output .env.example --force
`;

export const initCommand: Command = {
  name: 'init',
  summary: 'Generate a safe .env.example from an existing .env',
  help: HELP,
  run(argv, io) {
    const values = parseCommandArgs('init', argv, {
      env: { type: 'string' },
      output: { type: 'string' },
      force: { type: 'boolean' },
    });
    const envFile = optionalPath(values.env, '--env', 'init') ?? '.env';
    const outputFile = optionalPath(values.output, '--output', 'init') ?? '.env.example';
    const outputPath = resolve(io.cwd, outputFile);

    if (resolve(io.cwd, envFile) === outputPath) {
      throw new UsageError('--env and --output must be different files', 'init');
    }

    const source = readTextFile(io.cwd, envFile, `Env file not found: ${envFile}`);
    const result = generateExample(source, { sourceFile: envFile });

    if (result.errors.length > 0) {
      const details = result.errors.map((error) => `  ${envFile}:${error.line}  ${error.message}`).join('\n');
      throw new EnvguardError(
        `Could not parse ${envFile}:\n${details}`,
        'Fix the lines above and run envguard init again.',
      );
    }
    if (existsSync(outputPath) && values.force !== true) {
      throw new EnvguardError(`${outputFile} already exists`, 'Use --force to overwrite it.');
    }

    writeFileSync(outputPath, result.content, 'utf8');

    const palette = createPalette(io.color);
    io.stdout(
      `${palette.green('✔')} Wrote ${outputFile} with ${plural(result.variables, 'variable')} ` +
        palette.dim(`(${result.typed} typed, ${result.optional} optional)`) +
        '\n',
    );
    return 0;
  },
};
