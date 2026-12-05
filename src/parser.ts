/**
 * A small, dependency-free `.env` parser.
 *
 * Supported syntax:
 * - `KEY=value` with optional whitespace around `=` and an optional `export ` prefix
 * - full-line comments (`# ...`) and inline comments (` # ...` after an unquoted value,
 *   or anything after the closing quote of a quoted value)
 * - double-quoted values with escapes (`\n`, `\r`, `\t`, `\"`, `\\`)
 * - single-quoted and backtick-quoted values, taken literally
 * - quoted values spanning multiple lines
 * - empty values (`KEY=`, `KEY=""`, `KEY= # comment`)
 *
 * Unquoted values end at the first `#` that starts the value or follows whitespace,
 * so `URL=https://example.com/#anchor` keeps its fragment while `KEY=value # note`
 * yields `value`. Quote a value that must start with `#` or contain ` #`.
 */

export type QuoteStyle = 'none' | 'double' | 'single' | 'backtick';

export interface EnvEntry {
  /** Variable name. */
  key: string;
  /** Value with surrounding quotes removed and escapes applied. */
  value: string;
  /** 1-based line on which the entry starts. */
  line: number;
  /** 1-based line on which the entry ends (differs from `line` for multiline values). */
  endLine: number;
  /** How the value was quoted. */
  quote: QuoteStyle;
  /** Text of the inline comment after the value, without the leading `#`. */
  inlineComment?: string;
  /** Full-line comments directly above the entry (no blank line in between), without `#`. */
  leadingComments: string[];
}

export interface ParseIssue {
  /** 1-based line number. */
  line: number;
  message: string;
}

export interface ParseResult {
  entries: EnvEntry[];
  errors: ParseIssue[];
}

const ENTRY_RE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=(.*)$/;

const QUOTES: Readonly<Record<string, QuoteStyle>> = {
  '"': 'double',
  "'": 'single',
  '`': 'backtick',
};

const DOUBLE_QUOTE_ESCAPES: Readonly<Record<string, string>> = {
  n: '\n',
  r: '\r',
  t: '\t',
  '"': '"',
  '\\': '\\',
};

/** Parse the contents of a `.env` file. Never throws; problems are returned in `errors`. */
export function parseEnv(content: string): ParseResult {
  const lines = content.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const entries: EnvEntry[] = [];
  const errors: ParseIssue[] = [];
  let comments: string[] = [];

  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index] ?? '';
    const lineNumber = index + 1;
    const trimmed = raw.trim();

    if (trimmed === '') {
      comments = [];
      continue;
    }
    if (trimmed.startsWith('#')) {
      comments.push(trimmed.slice(1).trim());
      continue;
    }

    const match = ENTRY_RE.exec(raw);
    const key = match?.[1];
    if (!match || key === undefined) {
      // Never echo the line itself: it may contain a secret.
      errors.push({ line: lineNumber, message: 'Invalid line: expected KEY=VALUE' });
      comments = [];
      continue;
    }

    const rest = match[2] ?? '';
    const valueText = rest.trimStart();
    const quoteChar = valueText.charAt(0);
    const quote = QUOTES[quoteChar];

    let value: string;
    let inlineComment: string | undefined;
    let endIndex = index;

    if (quote !== undefined) {
      const quoted = readQuoted(lines, index, valueText.slice(1), quoteChar);
      if (!quoted) {
        errors.push({ line: lineNumber, message: `Unterminated ${quote}-quoted value for ${key}` });
        comments = [];
        continue;
      }
      endIndex = quoted.endIndex;
      value = quote === 'double' ? unescapeDoubleQuoted(quoted.inner) : quoted.inner;
      const tail = quoted.after.trim();
      if (tail.startsWith('#')) {
        inlineComment = tail.slice(1).trim();
      } else if (tail !== '') {
        errors.push({
          line: endIndex + 1,
          message: `Unexpected characters after the closing quote of ${key}`,
        });
      }
    } else {
      const commentStart = /(?:^|\s)#/.exec(rest);
      if (commentStart) {
        value = rest.slice(0, commentStart.index).trim();
        inlineComment = rest
          .slice(commentStart.index)
          .replace(/^\s*#/, '')
          .trim();
      } else {
        value = rest.trim();
      }
    }

    const entry: EnvEntry = {
      key,
      value,
      line: lineNumber,
      endLine: endIndex + 1,
      quote: quote ?? 'none',
      leadingComments: comments,
    };
    if (inlineComment !== undefined) entry.inlineComment = inlineComment;
    entries.push(entry);

    comments = [];
    index = endIndex;
  }

  return { entries, errors };
}

interface QuotedValue {
  inner: string;
  after: string;
  endIndex: number;
}

function readQuoted(
  lines: readonly string[],
  startIndex: number,
  firstChunk: string,
  quoteChar: string,
): QuotedValue | undefined {
  let buffer = firstChunk;
  let index = startIndex;
  for (;;) {
    const close = findClosingQuote(buffer, quoteChar);
    if (close !== -1) {
      return { inner: buffer.slice(0, close), after: buffer.slice(close + 1), endIndex: index };
    }
    index++;
    if (index >= lines.length) return undefined;
    buffer += `\n${lines[index] ?? ''}`;
  }
}

function findClosingQuote(text: string, quoteChar: string): number {
  if (quoteChar !== '"') return text.indexOf(quoteChar);
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\\') {
      i++;
    } else if (char === '"') {
      return i;
    }
  }
  return -1;
}

function unescapeDoubleQuoted(raw: string): string {
  return raw.replace(/\\([nrt"\\])/g, (sequence, char: string) => DOUBLE_QUOTE_ESCAPES[char] ?? sequence);
}

/** Map each key to its last definition (later definitions win, like dotenv). */
export function toEntryMap(entries: readonly EnvEntry[]): Map<string, EnvEntry> {
  const map = new Map<string, EnvEntry>();
  for (const entry of entries) map.set(entry.key, entry);
  return map;
}

/** Return keys that are defined more than once, with the lines of every definition. */
export function findDuplicateKeys(entries: readonly EnvEntry[]): Map<string, number[]> {
  const lines = new Map<string, number[]>();
  for (const entry of entries) {
    const seen = lines.get(entry.key);
    if (seen) seen.push(entry.line);
    else lines.set(entry.key, [entry.line]);
  }
  for (const [key, seen] of lines) {
    if (seen.length < 2) lines.delete(key);
  }
  return lines;
}
