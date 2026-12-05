import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { maskSecret } from '../src/scan/mask.js';
import { looksLikeSecretValue, shannonEntropy } from '../src/scan/rules.js';
import { scanPath, scanText } from '../src/scan/scanner.js';
import { tokens } from './fixtures/tokens.js';
import { createTempDir, type TempDir } from './helpers.js';

describe('scanText', () => {
  it.each([
    ['aws-access-key-id', () => `aws_access_key_id = ${tokens.awsAccessKeyId()}`],
    ['aws-secret-access-key', () => `aws_secret_access_key = "${tokens.awsSecretAccessKey()}"`],
    ['github-token', () => `GITHUB_TOKEN=${tokens.githubToken()}`],
    ['github-token', () => `token: ${tokens.githubFineGrainedToken()}`],
    ['stripe-secret-key', () => `const stripe = new Stripe('${tokens.stripeSecretKey()}');`],
    ['slack-token', () => `SLACK_BOT_TOKEN=${tokens.slackToken()}`],
    ['google-api-key', () => `"key": "${tokens.googleApiKey()}"`],
    ['npm-token', () => `//registry.npmjs.org/:_authToken=${tokens.npmToken()}`],
    ['private-key', () => tokens.privateKeyHeader()],
    ['generic-secret', () => `API_KEY=${tokens.genericSecret()}`],
    ['generic-secret', () => `const apiKey = '${tokens.genericSecret()}';`],
    ['generic-secret', () => `"client_secret": "${tokens.genericSecret()}"`],
    ['generic-secret', () => `password => "${tokens.genericSecret()}"`],
  ])('detects %s', (rule, line) => {
    expect(scanText(line(), 'file.txt').map((finding) => finding.rule)).toEqual([rule]);
  });

  it('reports the file label and 1-based line and column numbers', () => {
    const text = ['first line', '', `  const key = '${tokens.stripeSecretKey()}';`].join('\n');
    expect(scanText(text, 'src/pay.ts')).toEqual([
      {
        file: 'src/pay.ts',
        line: 3,
        column: 16,
        rule: 'stripe-secret-key',
        description: 'Stripe secret or restricted key',
        preview: maskSecret(tokens.stripeSecretKey()),
      },
    ]);
  });

  it('masks secrets in previews and never exposes the full value', () => {
    const secret = tokens.githubToken();
    const [finding] = scanText(`x=${secret}`, 'f');
    expect(finding?.preview).toBe(`${secret.slice(0, 4)}********${secret.slice(-2)}`);
    expect(JSON.stringify(finding)).not.toContain(secret.slice(4, -2));
  });

  it('finds several secrets on one line and across lines, in order', () => {
    const text = `${tokens.npmToken()} ${tokens.githubToken()}\r\nnothing\n${tokens.awsAccessKeyId()}`;
    expect(scanText(text, 'f').map(({ rule, line }) => `${line}:${rule}`)).toEqual([
      '1:npm-token',
      '1:github-token',
      '3:aws-access-key-id',
    ]);
  });

  it('reports a provider-specific finding instead of an overlapping generic one', () => {
    const findings = scanText(`GITHUB_TOKEN="${tokens.githubToken()}"`, 'f');
    expect(findings.map((finding) => finding.rule)).toEqual(['github-token']);
  });

  it('skips lines that contain the envguard-ignore marker', () => {
    expect(scanText(`KEY=${tokens.githubToken()} # envguard-ignore`, 'f')).toEqual([]);
    expect(scanText(`KEY=${tokens.githubToken()} // envguard-ignore: test fixture`, 'f')).toEqual([]);
  });

  it('does not match provider tokens embedded in longer identifiers', () => {
    expect(scanText(`x${tokens.npmToken()}x`, 'f')).toEqual([]);
    expect(scanText(`${tokens.awsAccessKeyId()}EXTRA`, 'f')).toEqual([]);
  });

  it('does not flag common non-secret assignments', () => {
    const benign = [
      'const token = process.env.API_TOKEN;',
      'password: ${{ secrets.DB_PASSWORD }}',
      'API_KEY=your-api-key-goes-here-123',
      'SECRET_KEY=changeme1234567890abc',
      'token = getTokenFromVault(name)',
      'const tokenizer = "bert-base-uncased";',
      'PASSWORD=hunter2',
      'api_key_header: X-Api-Key-Header-Name',
      '"integrity": "sha512-abc"',
      `AUTH_TOKEN=${'a'.repeat(32)}1`,
      'secret = "short1"',
      'const password = config.database.password;',
    ];
    for (const line of benign) expect(scanText(line, 'f'), line).toEqual([]);
  });
});

describe('maskSecret', () => {
  it('keeps at most a short prefix and suffix', () => {
    expect(maskSecret('abcdefghijklmnopqrst')).toBe('abcd********st');
    expect(maskSecret('abcdefghij')).toBe('ab********');
    expect(maskSecret('short')).toBe('********');
    expect(maskSecret('')).toBe('********');
  });

  it('uses a fixed-width mask that does not reveal the length', () => {
    expect(maskSecret('a'.repeat(20)).length).toBe(maskSecret('a'.repeat(200)).length);
  });
});

describe('generic rule heuristics', () => {
  it('computes Shannon entropy', () => {
    expect(shannonEntropy('')).toBe(0);
    expect(shannonEntropy('aaaa')).toBe(0);
    expect(shannonEntropy('ab')).toBe(1);
    expect(shannonEntropy('abcd')).toBe(2);
  });

  it('accepts high-entropy values and rejects placeholders and identifiers', () => {
    expect(looksLikeSecretValue(tokens.genericSecret())).toBe(true);
    expect(looksLikeSecretValue('process.env.SECRET_2')).toBe(false);
    expect(looksLikeSecretValue('example1234567890ABCDEF')).toBe(false);
    expect(looksLikeSecretValue('abcdefghijklmnopqrst')).toBe(false);
    expect(looksLikeSecretValue('a1')).toBe(false);
  });
});

describe('scanPath', () => {
  let dir: TempDir;
  const leak = (): string => `export const stripeKey = '${tokens.stripeSecretKey()}';\n`;

  beforeEach(() => {
    dir = createTempDir();
  });
  afterEach(() => {
    dir.cleanup();
  });

  it('scans a directory tree and reports paths relative to the working directory', () => {
    dir.write('src/config.ts', leak());
    dir.write('README.md', '# nothing to see\n');
    const result = scanPath('.', { cwd: dir.path });
    expect(result).toMatchObject({ target: '.', filesScanned: 2, filesSkipped: 0 });
    expect(result.findings).toMatchObject([{ file: 'src/config.ts', line: 1, column: 27, rule: 'stripe-secret-key' }]);
  });

  it('always skips node_modules, .git, and dist directories', () => {
    for (const directory of ['node_modules/pkg', '.git', 'dist', 'packages/app/node_modules/lib', 'packages/app/dist']) {
      dir.write(`${directory}/leak.js`, leak());
    }
    dir.write('src/clean.js', 'console.log("hello");\n');
    const result = scanPath('.', { cwd: dir.path });
    expect(result.findings).toEqual([]);
    expect(result.filesScanned).toBe(1);
  });

  it('honours .gitignore files, including negations and nested files', () => {
    dir.write('.gitignore', 'ignored-dir/\n*.private\n!keep.private\n');
    dir.write('ignored-dir/a.txt', leak());
    dir.write('config.private', leak());
    dir.write('keep.private', leak());
    dir.write('sub/.gitignore', 'local-only.txt\n');
    dir.write('sub/local-only.txt', leak());
    dir.write('other/local-only.txt', leak());
    const files = scanPath('.', { cwd: dir.path }).findings.map((finding) => finding.file);
    expect(files.sort()).toEqual(['keep.private', 'other/local-only.txt']);
  });

  it('honours .gitignore files in parent directories up to the repository root', () => {
    mkdirSync(join(dir.path, '.git'));
    dir.write('.gitignore', '*.private\n');
    dir.write('packages/app/creds.private', leak());
    dir.write('packages/app/index.js', leak());
    const files = scanPath('packages/app', { cwd: dir.path }).findings.map((finding) => finding.file);
    expect(files).toEqual(['packages/app/index.js']);
  });

  it('skips binary files and files above the size limit', () => {
    dir.write('image.png', leak());
    dir.write('blob.dat', Buffer.concat([Buffer.from(leak()), Buffer.from([0, 1, 2, 3])]));
    dir.write('big.txt', `${leak()}${'x'.repeat(4096)}\n`);
    dir.write('small.txt', leak());
    const result = scanPath('.', { cwd: dir.path, maxFileSize: 1024 });
    expect(result.findings.map((finding) => finding.file)).toEqual(['small.txt']);
    expect(result).toMatchObject({ filesScanned: 1, filesSkipped: 3 });
  });

  it.skipIf(process.platform === 'win32')('does not follow symbolic links', () => {
    const outside = createTempDir();
    try {
      outside.write('secret.txt', leak());
      symlinkSync(outside.path, join(dir.path, 'linked-dir'));
      symlinkSync(join(outside.path, 'secret.txt'), join(dir.path, 'linked-file.txt'));
      expect(scanPath('.', { cwd: dir.path }).findings).toEqual([]);
    } finally {
      outside.cleanup();
    }
  });

  it('scans a single file', () => {
    dir.write('settings.yml', `api:\n  key_one: ok\n  token: ${tokens.githubToken()}\n`);
    expect(scanPath('settings.yml', { cwd: dir.path }).findings).toMatchObject([
      { file: 'settings.yml', line: 3, rule: 'github-token' },
    ]);
  });

  it('throws a friendly error when the path does not exist', () => {
    expect(() => scanPath('missing', { cwd: dir.path })).toThrow('Path not found: missing');
  });
});
