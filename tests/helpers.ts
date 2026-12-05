import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../src/run.js';

/** Repository root (contains package.json and examples/). */
export const ROOT = fileURLToPath(new URL('..', import.meta.url));

export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Run the CLI in-process and capture its output. */
export function runCli(args: string[], cwd: string = ROOT, color = false): CliResult {
  let stdout = '';
  let stderr = '';
  const code = run(args, {
    cwd,
    color,
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  });
  return { code, stdout, stderr };
}

export interface TempDir {
  path: string;
  /** Write a file (creating parent directories). `relativePath` uses `/` separators. */
  write(relativePath: string, content: string | Uint8Array): string;
  cleanup(): void;
}

/** Create a fresh directory under the OS temp directory. */
export function createTempDir(): TempDir {
  const path = mkdtempSync(join(tmpdir(), 'envguard-test-'));
  return {
    path,
    write(relativePath, content) {
      const file = join(path, ...relativePath.split('/'));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
      return file;
    },
    cleanup() {
      rmSync(path, { recursive: true, force: true });
    },
  };
}
