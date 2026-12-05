import { readFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

/**
 * A minimal `.gitignore` implementation covering the syntax used in practice:
 * comments, blank lines, `!` negation, trailing `/` (directories only), leading
 * or embedded `/` (anchored to the `.gitignore` directory), `*`, `?`, `[...]`,
 * and `**` (any number of directories).
 */

export interface IgnoreRule {
  /** Original pattern text, for debugging. */
  source: string;
  negate: boolean;
  directoryOnly: boolean;
  /** Anchored rules match the path relative to the `.gitignore` directory; others match the basename. */
  anchored: boolean;
  regex: RegExp;
}

export interface IgnoreFile {
  /** Absolute path of the directory containing the `.gitignore`. */
  base: string;
  rules: IgnoreRule[];
}

export function parseGitignore(content: string): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (const rawLine of content.split(/\r\n|\r|\n/)) {
    let line = rawLine.replace(/(?<!\\)\s+$/, '');
    if (line === '' || line.startsWith('#')) continue;

    let negate = false;
    if (line.startsWith('!')) {
      negate = true;
      line = line.slice(1);
    } else if (line.startsWith('\\!') || line.startsWith('\\#')) {
      line = line.slice(1);
    }

    let directoryOnly = false;
    if (line.endsWith('/')) {
      directoryOnly = true;
      line = line.replace(/\/+$/, '');
    }
    if (line === '') continue;

    const anchored = line.includes('/');
    if (line.startsWith('/')) line = line.slice(1);

    rules.push({
      source: rawLine,
      negate,
      directoryOnly,
      anchored,
      regex: new RegExp(`^${globToRegexSource(line)}$`),
    });
  }
  return rules;
}

function escapeRegex(char: string): string {
  return /[.*+?^${}()|[\]\\/]/.test(char) ? `\\${char}` : char;
}

function globToRegexSource(glob: string): string {
  let source = '';
  for (let i = 0; i < glob.length; i++) {
    const char = glob.charAt(i);
    if (char === '*') {
      if (glob.charAt(i + 1) === '*') {
        const atSegmentStart = i === 0 || glob.charAt(i - 1) === '/';
        const followedBySlash = glob.charAt(i + 2) === '/';
        const atEnd = i + 2 === glob.length;
        if (atSegmentStart && followedBySlash) {
          source += '(?:.*/)?';
          i += 2;
          continue;
        }
        if (atSegmentStart && atEnd) {
          source += '.*';
          i += 1;
          continue;
        }
        source += '[^/]*';
        i += 1;
        continue;
      }
      source += '[^/]*';
    } else if (char === '?') {
      source += '[^/]';
    } else if (char === '[') {
      const end = glob.indexOf(']', i + 2);
      if (end === -1) {
        source += '\\[';
        continue;
      }
      let body = glob.slice(i + 1, end);
      if (body.startsWith('!')) body = `^${body.slice(1)}`;
      source += `[${body.replace(/\\/g, '\\\\')}]`;
      i = end;
    } else if (char === '\\') {
      if (i + 1 < glob.length) {
        source += escapeRegex(glob.charAt(i + 1));
        i++;
      }
    } else {
      source += escapeRegex(char);
    }
  }
  return source;
}

/** Load `<dir>/.gitignore` if it exists. */
export function loadIgnoreFile(directory: string): IgnoreFile | undefined {
  let content: string;
  try {
    content = readFileSync(join(directory, '.gitignore'), 'utf8');
  } catch {
    return undefined;
  }
  const rules = parseGitignore(content);
  return rules.length > 0 ? { base: directory, rules } : undefined;
}

/**
 * Decide whether an absolute path is ignored. Files are checked in order
 * (outermost `.gitignore` first) and the last matching rule wins.
 */
export function isIgnored(files: readonly IgnoreFile[], absolutePath: string, isDirectory: boolean): boolean {
  let ignored = false;
  for (const file of files) {
    const rel = relative(file.base, absolutePath);
    if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) continue;
    const posixPath = sep === '/' ? rel : rel.split(sep).join('/');
    const basename = posixPath.slice(posixPath.lastIndexOf('/') + 1);
    for (const rule of file.rules) {
      if (rule.directoryOnly && !isDirectory) continue;
      if (rule.regex.test(rule.anchored ? posixPath : basename)) ignored = !rule.negate;
    }
  }
  return ignored;
}
