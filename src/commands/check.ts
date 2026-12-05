import { checkEnv, type CheckResult } from '../check.js';
import { EnvguardError } from '../errors.js';
import { createPalette, plural, type Palette } from '../io.js';
import { optionalPath, parseCommandArgs, readTextFile, writeJson, type Command } from './shared.js';

const HELP = `Usage: envguard check [options]

Validate a .env file against the variables documented in .env.example.
Reports missing variables, empty values, values that do not match their
@type or @enum annotation and, with --strict, undocumented variables.
Variable values are never printed.

Options:
  --env <path>       Env file to validate (default: .env)
  --example <path>   Example file with the documented variables (default: .env.example)
  --strict           Also fail on variables that are not in the example file
  --json             Print a machine-readable JSON report
  -h, --help         Show this help

Schema annotations (in .env.example comments):
  @type=<type>       string, number, integer, boolean, url, port, email, json
  @optional          The variable may be missing or empty
  @enum=a,b,c        The value must be one of the listed values

Examples:
  envguard check
  envguard check --env .env.production --strict
  envguard check --json > envguard-report.json
`;

export const checkCommand: Command = {
  name: 'check',
  summary: 'Validate .env against .env.example (missing, empty, and mistyped values)',
  help: HELP,
  run(argv, io) {
    const values = parseCommandArgs('check', argv, {
      env: { type: 'string' },
      example: { type: 'string' },
      strict: { type: 'boolean' },
      json: { type: 'boolean' },
    });
    const envFile = optionalPath(values.env, '--env', 'check') ?? '.env';
    const exampleFile = optionalPath(values.example, '--example', 'check') ?? '.env.example';
    const strict = values.strict === true;
    const json = values.json === true;

    let result: CheckResult;
    try {
      const exampleContent = readTextFile(
        io.cwd,
        exampleFile,
        `Example file not found: ${exampleFile}`,
        "Run 'envguard init' to generate one from your .env file.",
      );
      const envContent = readTextFile(
        io.cwd,
        envFile,
        `Env file not found: ${envFile}`,
        `Create it, for example by copying ${exampleFile} and filling in the values.`,
      );
      result = checkEnv(envContent, exampleContent, { strict, envFile, exampleFile });
    } catch (error) {
      if (json && error instanceof EnvguardError) {
        writeJson(io, { ok: false, envFile, exampleFile, strict, error: error.message });
        return 1;
      }
      throw error;
    }

    if (json) {
      writeJson(io, {
        ok: result.ok,
        envFile,
        exampleFile,
        strict,
        summary: result.summary,
        issues: result.issues,
      });
    } else {
      io.stdout(formatCheckReport(result, envFile, exampleFile, strict, createPalette(io.color)));
    }
    return result.ok ? 0 : 1;
  },
};

export function formatCheckReport(
  result: CheckResult,
  envFile: string,
  exampleFile: string,
  strict: boolean,
  palette: Palette,
): string {
  const { summary } = result;
  const lines = [`${palette.bold('envguard check')} ${palette.dim(`${envFile} against ${exampleFile}${strict ? ' (strict)' : ''}`)}`];

  if (result.issues.length > 0) {
    lines.push('');
    const width = Math.max(...result.issues.map((issue) => (issue.key ?? '').length));
    for (const issue of result.issues) {
      const icon = issue.severity === 'error' ? palette.red('✖') : palette.yellow('⚠');
      const subject = width > 0 ? `${palette.bold((issue.key ?? '').padEnd(width))}  ` : '';
      const location = palette.dim(`[${issue.file}${issue.line === undefined ? '' : `:${issue.line}`}]`);
      lines.push(`  ${icon} ${subject}${issue.message}  ${location}`);
    }
  }

  lines.push('');
  const counts = palette.dim(
    `(${plural(summary.documented, 'variable')} documented, ${plural(summary.defined, 'variable')} defined)`,
  );
  if (result.ok) {
    const warnings = summary.warnings > 0 ? ` with ${plural(summary.warnings, 'warning')}` : '';
    lines.push(`${palette.green('✔')} ${envFile} is valid${warnings} ${counts}`);
  } else {
    const warnings = summary.warnings > 0 ? `, ${plural(summary.warnings, 'warning')}` : '';
    lines.push(`${palette.red('✖')} ${plural(summary.errors, 'error')}${warnings} ${counts}`);
  }
  return `${lines.join('\n')}\n`;
}
