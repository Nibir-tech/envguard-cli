import { existsSync, readdirSync, readFileSync, statSync, type Dirent } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { EnvguardError } from '../errors.js';
import { isIgnored, loadIgnoreFile, type IgnoreFile } from './gitignore.js';
import { maskSecret } from './mask.js';
import { RULES, type SecretRule } from './rules.js';

export interface Finding {
  /** File path relative to the working directory, with `/` separators. */
  file: string;
  /** 1-based line number. */
  line: number;
  /** 1-based column where the secret starts. */
  column: number;
  /** Rule identifier, e.g. `github-token`. */
  rule: string;
  /** Human-readable rule description. */
  description: string;
  /** Masked preview of the secret. The full secret is never reported. */
  preview: string;
}

export interface ScanOptions {
  /** Directory used to resolve the target and to display relative paths. Defaults to `process.cwd()`. */
  cwd?: string;
  /** Files larger than this many bytes are skipped. Defaults to 1 MiB. */
  maxFileSize?: number;
  /** Rules to apply. Defaults to the built-in rules. */
  rules?: readonly SecretRule[];
}

export interface ScanResult {
  /** The target as given. */
  target: string;
  filesScanned: number;
  /** Binary, oversized, or unreadable files that were not scanned. */
  filesSkipped: number;
  findings: Finding[];
}

/** Directories that are never scanned, regardless of `.gitignore`. */
export const ALWAYS_SKIPPED_DIRECTORIES: readonly string[] = ['node_modules', '.git', 'dist'];

/** Lines containing this marker are not scanned. */
export const IGNORE_MARKER = 'envguard-ignore';

export const DEFAULT_MAX_FILE_SIZE = 1024 * 1024;

const SKIPPED_DIRECTORIES = new Set(ALWAYS_SKIPPED_DIRECTORIES);

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.webp', '.avif', '.tif', '.tiff', '.psd',
  '.pdf', '.zip', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar', '.tar', '.jar', '.war', '.class',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.o', '.a', '.wasm', '.pyc', '.node',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.mp3', '.mp4', '.m4a', '.mov', '.avi', '.mkv', '.wav', '.flac', '.ogg', '.webm',
  '.sqlite', '.sqlite3', '.db',
]);

interface ScanState {
  filesScanned: number;
  filesSkipped: number;
  findings: Finding[];
}

interface Located {
  start: number;
  end: number;
  generic: boolean;
  finding: Finding;
}

/** Scan a block of text. `file` is only used to label findings. */
export function scanText(text: string, file: string, rules: readonly SecretRule[] = RULES): Finding[] {
  const findings: Finding[] = [];
  const lines = text.split(/\r\n|\r|\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? '';
    if (line.includes(IGNORE_MARKER)) continue;
    findings.push(...scanLine(line, index + 1, file, rules));
  }
  return findings;
}

function scanLine(line: string, lineNumber: number, file: string, rules: readonly SecretRule[]): Finding[] {
  const located: Located[] = [];
  for (const rule of rules) {
    for (const match of line.matchAll(rule.pattern)) {
      const secret = match.groups?.secret ?? match[0];
      if (rule.validate && !rule.validate(secret)) continue;
      const start = match.index + match[0].lastIndexOf(secret);
      located.push({
        start,
        end: start + secret.length,
        generic: rule.generic === true,
        finding: {
          file,
          line: lineNumber,
          column: start + 1,
          rule: rule.id,
          description: rule.description,
          preview: maskSecret(secret),
        },
      });
    }
  }
  const specific = located.filter((item) => !item.generic);
  return located
    .filter((item) => !item.generic || !specific.some((other) => item.start < other.end && other.start < item.end))
    .sort((a, b) => a.start - b.start)
    .map((item) => item.finding);
}

/**
 * Scan a file or directory for secrets. Directories are walked recursively,
 * honouring `.gitignore` files (including those in parent directories up to the
 * repository root) and always skipping `node_modules`, `.git`, and `dist`.
 * Symbolic links are not followed. Binary and oversized files are skipped.
 */
export function scanPath(target: string, options: ScanOptions = {}): ScanResult {
  const cwd = options.cwd ?? process.cwd();
  const maxFileSize = options.maxFileSize ?? DEFAULT_MAX_FILE_SIZE;
  const rules = options.rules ?? RULES;
  const root = resolve(cwd, target);

  let stats;
  try {
    stats = statSync(root);
  } catch {
    throw new EnvguardError(`Path not found: ${target}`);
  }

  const state: ScanState = { filesScanned: 0, filesSkipped: 0, findings: [] };
  const display = (absolutePath: string): string => toPosix(relative(cwd, absolutePath)) || basename(absolutePath);

  const scanFile = (absolutePath: string, size: number): void => {
    if (size > maxFileSize || BINARY_EXTENSIONS.has(extname(absolutePath).toLowerCase())) {
      state.filesSkipped++;
      return;
    }
    let buffer: Buffer;
    try {
      buffer = readFileSync(absolutePath);
    } catch {
      state.filesSkipped++;
      return;
    }
    if (buffer.subarray(0, 8000).includes(0)) {
      state.filesSkipped++;
      return;
    }
    state.filesScanned++;
    state.findings.push(...scanText(buffer.toString('utf8'), display(absolutePath), rules));
  };

  const walk = (directory: string, inherited: readonly IgnoreFile[]): void => {
    const own = loadIgnoreFile(directory);
    const ignoreFiles = own ? [...inherited, own] : inherited;
    let entries: Dirent[];
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const absolutePath = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (SKIPPED_DIRECTORIES.has(entry.name) || isIgnored(ignoreFiles, absolutePath, true)) continue;
        walk(absolutePath, ignoreFiles);
      } else if (entry.isFile()) {
        if (entry.name === '.git' || isIgnored(ignoreFiles, absolutePath, false)) continue;
        let size: number;
        try {
          size = statSync(absolutePath).size;
        } catch {
          state.filesSkipped++;
          continue;
        }
        scanFile(absolutePath, size);
      }
    }
  };

  if (stats.isFile()) {
    scanFile(root, stats.size);
  } else if (stats.isDirectory()) {
    walk(root, ancestorIgnoreFiles(root));
  } else {
    throw new EnvguardError(`Not a file or directory: ${target}`);
  }

  return { target, ...state };
}

/**
 * When `directory` is inside a Git repository, return the `.gitignore` files of
 * its ancestors up to the repository root (outermost first).
 */
function ancestorIgnoreFiles(directory: string): IgnoreFile[] {
  const ancestors: string[] = [];
  let current = directory;
  while (!existsSync(join(current, '.git'))) {
    const parent = dirname(current);
    if (parent === current) return [];
    ancestors.push(parent);
    current = parent;
  }
  return ancestors
    .reverse()
    .map((ancestor) => loadIgnoreFile(ancestor))
    .filter((file): file is IgnoreFile => file !== undefined);
}

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}
