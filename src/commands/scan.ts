import { EnvguardError } from '../errors.js';
import { createPalette, plural, type Palette } from '../io.js';
import { IGNORE_MARKER, scanPath, type ScanResult } from '../scan/scanner.js';
import { optionalPath, parseCommandArgs, writeJson, type Command } from './shared.js';

const HELP = `Usage: envguard scan [options]

Scan files for accidentally committed secrets. Honours .gitignore files and
always skips node_modules, .git, dist, binary files, and files over 1 MiB.
Findings show the file, line, rule, and a masked preview: never the full secret.

Options:
  --path <path>   File or directory to scan (default: .)
  --json          Print a machine-readable JSON report
  -h, --help      Show this help

Detects AWS access keys, GitHub tokens, Stripe keys, Slack tokens, Google API
keys, npm tokens, private key blocks, and high-entropy values assigned to names
such as API_KEY, SECRET, TOKEN, or PASSWORD.

Add "${IGNORE_MARKER}" anywhere on a line to suppress findings on that line.

Examples:
  envguard scan
  envguard scan --path src
  envguard scan --json > secrets-report.json
`;

export const scanCommand: Command = {
  name: 'scan',
  summary: 'Scan files for accidentally committed secrets',
  help: HELP,
  run(argv, io) {
    const values = parseCommandArgs('scan', argv, {
      path: { type: 'string' },
      json: { type: 'boolean' },
    });
    const target = optionalPath(values.path, '--path', 'scan') ?? '.';
    const json = values.json === true;

    let result: ScanResult;
    try {
      result = scanPath(target, { cwd: io.cwd });
    } catch (error) {
      if (json && error instanceof EnvguardError) {
        writeJson(io, { ok: false, path: target, error: error.message });
        return 1;
      }
      throw error;
    }

    const ok = result.findings.length === 0;
    if (json) {
      writeJson(io, {
        ok,
        path: target,
        filesScanned: result.filesScanned,
        filesSkipped: result.filesSkipped,
        findings: result.findings,
      });
    } else {
      io.stdout(formatScanReport(result, createPalette(io.color)));
    }
    return ok ? 0 : 1;
  },
};

export function formatScanReport(result: ScanResult, palette: Palette): string {
  const skipped = result.filesSkipped > 0 ? `, ${result.filesSkipped} skipped` : '';
  const lines = [
    `${palette.bold('envguard scan')} ${palette.dim(`${result.target} (${plural(result.filesScanned, 'file')} scanned${skipped})`)}`,
    '',
  ];

  if (result.findings.length === 0) {
    lines.push(`${palette.green('✔')} No secrets found`);
    return `${lines.join('\n')}\n`;
  }

  const rows = result.findings.map((finding) => ({
    location: `${finding.file}:${finding.line}:${finding.column}`,
    rule: finding.rule,
    preview: finding.preview,
  }));
  const locationWidth = Math.max(...rows.map((row) => row.location.length));
  const ruleWidth = Math.max(...rows.map((row) => row.rule.length));
  for (const row of rows) {
    lines.push(
      `  ${palette.red('✖')} ${row.location.padEnd(locationWidth)}  ${palette.yellow(row.rule.padEnd(ruleWidth))}  ${palette.dim(row.preview)}`,
    );
  }

  const files = new Set(result.findings.map((finding) => finding.file)).size;
  lines.push(
    '',
    `${palette.red('✖')} ${plural(result.findings.length, 'potential secret')} found in ${plural(files, 'file')}`,
    palette.dim(
      `  Remove and rotate real secrets. Mark false positives with an "${IGNORE_MARKER}" comment on the line.`,
    ),
  );
  return `${lines.join('\n')}\n`;
}
