import { checkCommand } from './commands/check.js';
import { initCommand } from './commands/init.js';
import { scanCommand } from './commands/scan.js';
import type { Command } from './commands/shared.js';
import { EnvguardError, UsageError } from './errors.js';
import { createPalette, createProcessIO, type CliIO } from './io.js';
import { getVersion } from './version.js';

export const COMMANDS: readonly Command[] = [checkCommand, scanCommand, initCommand];

export function globalHelp(): string {
  const width = Math.max(...COMMANDS.map((command) => command.name.length));
  const commands = COMMANDS.map((command) => `  ${command.name.padEnd(width)}   ${command.summary}`).join('\n');
  return `envguard ${getVersion()}
Validate .env files against .env.example and catch leaked secrets.

Usage:
  envguard <command> [options]

Commands:
${commands}

Options:
  -h, --help      Show help ('envguard <command> --help' for command options)
  -v, --version   Show the version number

Exit codes:
  0  All checks passed
  1  Validation failed, secrets were found, or the command line was invalid
`;
}

/**
 * Run the CLI with the given arguments (without `node` and the script path)
 * and return the process exit code. Never throws.
 */
export function run(argv: readonly string[], io: CliIO = createProcessIO()): number {
  const palette = createPalette(io.color);
  try {
    const [first, ...rest] = argv;

    if (first === undefined || first === '-h' || first === '--help') {
      io.stdout(globalHelp());
      return 0;
    }
    if (first === '-v' || first === '--version') {
      io.stdout(`${getVersion()}\n`);
      return 0;
    }
    if (first === 'help') {
      const topic = rest[0];
      io.stdout(topic === undefined ? globalHelp() : findCommand(topic).help);
      return 0;
    }
    if (first.startsWith('-')) {
      throw new UsageError(`Unknown option '${first}'`);
    }

    const command = findCommand(first);
    if (rest.includes('-h') || rest.includes('--help')) {
      io.stdout(command.help);
      return 0;
    }
    return command.run(rest, io);
  } catch (error) {
    if (error instanceof UsageError) {
      io.stderr(`${palette.red('error')}: ${error.message}\n`);
      const helpCommand = error.command === undefined ? 'envguard --help' : `envguard ${error.command} --help`;
      io.stderr(`Run '${helpCommand}' for usage.\n`);
      return 1;
    }
    if (error instanceof EnvguardError) {
      io.stderr(`${palette.red('error')}: ${error.message}\n`);
      if (error.hint !== undefined) io.stderr(`${error.hint}\n`);
      return 1;
    }
    const message = error instanceof Error ? error.message : String(error);
    io.stderr(`${palette.red('error')}: unexpected failure: ${message}\n`);
    return 1;
  }
}

function findCommand(name: string): Command {
  const command = COMMANDS.find((candidate) => candidate.name === name);
  if (command) return command;
  const suggestion = closestCommand(name);
  throw new UsageError(`Unknown command '${name}'${suggestion ? `. Did you mean '${suggestion}'?` : ''}`);
}

function closestCommand(name: string): string | undefined {
  let best: { name: string; distance: number } | undefined;
  for (const command of COMMANDS) {
    const distance = levenshtein(name.toLowerCase(), command.name);
    if (distance <= 2 && (!best || distance < best.distance)) best = { name: command.name, distance };
  }
  return best?.name;
}

function levenshtein(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost);
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}
