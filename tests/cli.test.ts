import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { supportsColor } from '../src/io.js';
import { tokens } from './fixtures/tokens.js';
import { createTempDir, ROOT, runCli, type TempDir } from './helpers.js';

interface PackageJson {
  name: string;
  version: string;
  bin: Record<string, string>;
  publishConfig?: { access?: string };
  repository: { type: string; url: string };
  homepage: string;
  bugs: { url: string };
}

const REPO_URL = 'https://github.com/Nibir-tech/envguard-cli';

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as PackageJson;

function readJson(...segments: string[]): { compilerOptions?: { newLine?: string } } {
  return JSON.parse(readFileSync(join(ROOT, ...segments), 'utf8')) as { compilerOptions?: { newLine?: string } };
}

const EXAMPLE_ARGS = ['--example', 'examples/.env.example'];

describe('global usage', () => {
  it.each([[['--help']], [['-h']], [[]]])('prints help for %j and exits 0', (args) => {
    const result = runCli(args);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('Usage:\n  envguard <command> [options]');
    for (const command of ['check', 'scan', 'init']) expect(result.stdout).toContain(`  ${command} `);
  });

  it.each(['--version', '-v'])('prints the package.json version for %s', (flag) => {
    expect(runCli([flag])).toEqual({ code: 0, stdout: `${pkg.version}\n`, stderr: '' });
  });

  it('prints help for "help" and "help <command>"', () => {
    expect(runCli(['help']).stdout).toContain('Commands:');
    expect(runCli(['help', 'scan']).stdout).toContain('Usage: envguard scan');
    expect(runCli(['help', 'nope']).code).toBe(1);
  });

  it.each(['check', 'scan', 'init'])('prints command help for "%s --help"', (command) => {
    for (const flag of ['--help', '-h']) {
      const result = runCli([command, flag]);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain(`Usage: envguard ${command} [options]`);
    }
  });

  it('rejects unknown commands with a suggestion', () => {
    const result = runCli(['chek']);
    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain("error: Unknown command 'chek'. Did you mean 'check'?");
    expect(result.stderr).toContain("Run 'envguard --help' for usage.");
    expect(runCli(['deploy']).stderr).not.toContain('Did you mean');
  });

  it('rejects unknown global options', () => {
    const result = runCli(['--nope']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("error: Unknown option '--nope'");
  });

  it('rejects unknown command options with a pointer to the command help', () => {
    const result = runCli(['check', '--nope']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("Unknown option '--nope'");
    expect(result.stderr).toContain("Run 'envguard check --help' for usage.");
    expect(result.stderr).not.toContain('To specify a positional argument');
  });

  it('rejects positional arguments, missing option values, and empty paths', () => {
    expect(runCli(['scan', 'src'])).toMatchObject({ code: 1, stderr: expect.stringContaining("Unexpected argument 'src'") as string });
    expect(runCli(['check', '--env'])).toMatchObject({ code: 1, stderr: expect.stringContaining('--env') as string });
    expect(runCli(['check', '--env='])).toMatchObject({ code: 1, stderr: expect.stringContaining('non-empty path') as string });
  });

  it('ships an executable entry point with a node shebang', () => {
    expect(pkg.bin).toEqual({ envguard: 'dist/cli.js' });
    expect(readFileSync(join(ROOT, 'src', 'cli.ts'), 'utf8').startsWith('#!/usr/bin/env node\n')).toBe(true);
  });
});

describe('packaging', () => {
  it('is published publicly under the scoped name', () => {
    expect(pkg.name).toBe('@zubayernibir6/envguard-cli');
    expect(pkg.publishConfig?.access).toBe('public');
  });

  it('points repository metadata at the Nibir-tech/envguard-cli repository', () => {
    expect(pkg.repository).toEqual({ type: 'git', url: `git+${REPO_URL}.git` });
    expect(pkg.homepage).toBe(`${REPO_URL}#readme`);
    expect(pkg.bugs).toEqual({ url: `${REPO_URL}/issues` });
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
    expect(readme).toContain(`[![CI](${REPO_URL}/actions/workflows/ci.yml/badge.svg)](${REPO_URL}/actions/workflows/ci.yml)`);
  });

  it('uses bin paths that npm does not need to rewrite', () => {
    // npm 11 warns '"bin[x]" script name ... was invalid and removed' when it has to
    // normalize a bin path, for example to strip a leading "./".
    for (const target of Object.values(pkg.bin)) {
      expect(target).toBe(posix.normalize(target));
      expect(target.startsWith('./')).toBe(false);
    }
  });

  it('documents the scoped package name for npx and npm install', () => {
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('npx @zubayernibir6/envguard-cli check');
    expect(readme).toContain('npm install -g @zubayernibir6/envguard-cli');
    expect(readme).not.toMatch(/(?:npx(?: --yes)?|npm install(?: -g| --save-dev)?) envguard-cli/);
  });

  it('forces LF line endings so the shebang never gets a carriage return', () => {
    expect(readFileSync(join(ROOT, '.gitattributes'), 'utf8')).toMatch(/^\* text=auto eol=lf$/m);
    expect(readJson('tsconfig.json').compilerOptions?.newLine).toBe('lf');
    expect(readJson('tsconfig.build.json').compilerOptions?.newLine).toBe('lf');
  });
});

describe('envguard check', () => {
  it('exits 0 for the valid example in strict mode', () => {
    const result = runCli(['check', '--env', 'examples/valid.env', ...EXAMPLE_ARGS, '--strict']);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('✔ examples/valid.env is valid');
  });

  it('exits 1 and lists every problem for the invalid example', () => {
    const result = runCli(['check', '--env', 'examples/invalid.env', ...EXAMPLE_ARGS]);
    expect(result.code).toBe(1);
    for (const key of ['NODE_ENV', 'APP_NAME', 'PORT', 'DEBUG', 'DATABASE_URL', 'MAX_CONNECTIONS', 'SUPPORT_EMAIL', 'API_KEY']) {
      expect(result.stdout).toContain(key);
    }
    expect(result.stdout).toContain('[examples/invalid.env:3]');
    expect(result.stdout).toContain('✖ 9 errors');
    expect(result.stdout).not.toContain('LEGACY_TIMEOUT');
  });

  it('reports undocumented variables with --strict', () => {
    const result = runCli(['check', '--env', 'examples/invalid.env', ...EXAMPLE_ARGS, '--strict']);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('LEGACY_TIMEOUT');
    expect(result.stdout).toContain('✖ 10 errors');
  });

  it('prints a JSON report with --json', () => {
    const result = runCli(['check', '--env', 'examples/invalid.env', ...EXAMPLE_ARGS, '--json']);
    expect(result.code).toBe(1);
    const report = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(report).toMatchObject({
      ok: false,
      envFile: 'examples/invalid.env',
      exampleFile: 'examples/.env.example',
      strict: false,
      summary: { errors: 9, warnings: 0, documented: 12, defined: 10 },
    });
    expect(report.issues).toContainEqual({
      severity: 'error',
      code: 'missing',
      key: 'APP_NAME',
      message: 'is required but missing from examples/invalid.env',
      file: 'examples/.env.example',
      line: 6,
    });
  });

  it('prints a passing JSON report', () => {
    const result = runCli(['check', '--env', 'examples/valid.env', ...EXAMPLE_ARGS, '--json']);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, issues: [] });
  });

  it('never prints variable values', () => {
    const result = runCli(['check', '--env', 'examples/invalid.env', ...EXAMPLE_ARGS, '--strict']);
    for (const value of ['staging', '80800', 'maybe', 'localhost:5432', 'not-an-email', '{beta:true}']) {
      expect(result.stdout).not.toContain(value);
    }
  });

  describe('in a project directory', () => {
    let dir: TempDir;
    beforeEach(() => {
      dir = createTempDir();
    });
    afterEach(() => {
      dir.cleanup();
    });

    it('uses .env and .env.example in the working directory by default', () => {
      dir.write('.env.example', 'PORT= # @type=port\n');
      dir.write('.env', 'PORT=3000\n');
      expect(runCli(['check'], dir.path).code).toBe(0);
      dir.write('.env', 'PORT=nope\n');
      expect(runCli(['check'], dir.path).code).toBe(1);
    });

    it('fails with a hint when the example file is missing', () => {
      dir.write('.env', 'A=1\n');
      const result = runCli(['check'], dir.path);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain('error: Example file not found: .env.example');
      expect(result.stderr).toContain('envguard init');
    });

    it('fails with a hint when the env file is missing', () => {
      dir.write('.env.example', 'A=\n');
      const result = runCli(['check'], dir.path);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain('error: Env file not found: .env');
    });

    it('reports missing files as JSON with --json', () => {
      dir.write('.env.example', 'A=\n');
      const result = runCli(['check', '--json'], dir.path);
      expect(result.code).toBe(1);
      expect(result.stderr).toBe('');
      expect(JSON.parse(result.stdout)).toEqual({
        ok: false,
        envFile: '.env',
        exampleFile: '.env.example',
        strict: false,
        error: 'Env file not found: .env',
      });
    });

    it('reports a directory passed as a file', () => {
      dir.write('.env.example', 'A=\n');
      dir.write('folder/file.txt', '');
      const result = runCli(['check', '--env', 'folder'], dir.path);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain('folder is a directory');
    });
  });
});

describe('envguard scan', () => {
  let dir: TempDir;
  beforeEach(() => {
    dir = createTempDir();
  });
  afterEach(() => {
    dir.cleanup();
  });

  it('exits 0 when no secrets are found', () => {
    dir.write('index.js', 'console.log("hello");\n');
    const result = runCli(['scan'], dir.path);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('1 file scanned');
    expect(result.stdout).toContain('✔ No secrets found');
  });

  it('exits 1, shows file, line, and rule, and never prints the full secret', () => {
    const secret = tokens.githubToken();
    dir.write('config/deploy.sh', `#!/bin/sh\nexport GH_TOKEN=${secret}\n`);
    const result = runCli(['scan'], dir.path);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('config/deploy.sh:2:17');
    expect(result.stdout).toContain('github-token');
    expect(result.stdout).toContain(`${secret.slice(0, 4)}********${secret.slice(-2)}`);
    expect(result.stdout).toContain('1 potential secret found in 1 file');
    expect(result.stdout).not.toContain(secret);
    expect(result.stderr).not.toContain(secret);
  });

  it('prints a JSON report with --json', () => {
    const secret = tokens.awsAccessKeyId();
    dir.write('app/settings.py', `AWS_ACCESS_KEY_ID = "${secret}"\n`);
    const result = runCli(['scan', '--path', 'app', '--json'], dir.path);
    expect(result.code).toBe(1);
    expect(result.stdout).not.toContain(secret);
    expect(JSON.parse(result.stdout)).toEqual({
      ok: false,
      path: 'app',
      filesScanned: 1,
      filesSkipped: 0,
      findings: [
        {
          file: 'app/settings.py',
          line: 1,
          column: 22,
          rule: 'aws-access-key-id',
          description: 'AWS access key ID',
          preview: `${secret.slice(0, 4)}********${secret.slice(-2)}`,
        },
      ],
    });
  });

  it('reports a missing --path as an error, in JSON too', () => {
    const plain = runCli(['scan', '--path', 'missing'], dir.path);
    expect(plain.code).toBe(1);
    expect(plain.stderr).toContain('error: Path not found: missing');

    const json = runCli(['scan', '--path', 'missing', '--json'], dir.path);
    expect(json.code).toBe(1);
    expect(JSON.parse(json.stdout)).toEqual({ ok: false, path: 'missing', error: 'Path not found: missing' });
  });

  it('flags the demo secret in examples/scan-demo', () => {
    const result = runCli(['scan', '--path', 'examples/scan-demo']);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('examples/scan-demo/config.js:6:');
    expect(result.stdout).toContain('generic-secret');
  });

  it.each(['src', 'tests'])('finds no secrets in the project %s directory', (path) => {
    const result = runCli(['scan', '--path', path]);
    expect(result.stdout).toContain('No secrets found');
    expect(result.code).toBe(0);
  });
});

describe('colors', () => {
  it('honours NO_COLOR, FORCE_COLOR, TERM=dumb, and TTY detection', () => {
    expect(supportsColor({ isTTY: true }, {})).toBe(true);
    expect(supportsColor({ isTTY: false }, {})).toBe(false);
    expect(supportsColor({}, {})).toBe(false);
    expect(supportsColor({ isTTY: true }, { NO_COLOR: '1' })).toBe(false);
    expect(supportsColor({ isTTY: true }, { NO_COLOR: '' })).toBe(true);
    expect(supportsColor({ isTTY: false }, { FORCE_COLOR: '1' })).toBe(true);
    expect(supportsColor({ isTTY: true }, { FORCE_COLOR: '0' })).toBe(false);
    expect(supportsColor({ isTTY: true }, { TERM: 'dumb' })).toBe(false);
  });

  it('only emits ANSI escape codes when color is enabled', () => {
    const args = ['check', '--env', 'examples/invalid.env', ...EXAMPLE_ARGS];
    expect(runCli(args, ROOT, false).stdout).not.toContain('\u001b[');
    expect(runCli(args, ROOT, true).stdout).toContain('\u001b[31m');
  });

  it('never colors JSON output', () => {
    const result = runCli(['check', '--env', 'examples/valid.env', ...EXAMPLE_ARGS, '--json'], ROOT, true);
    expect(result.stdout).not.toContain('\u001b[');
  });
});
