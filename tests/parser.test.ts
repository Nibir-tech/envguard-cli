import { describe, expect, it } from 'vitest';
import { findDuplicateKeys, parseEnv, toEntryMap } from '../src/parser.js';

function values(content: string): Record<string, string> {
  return Object.fromEntries(parseEnv(content).entries.map((entry) => [entry.key, entry.value]));
}

function entry(content: string, key: string) {
  const found = parseEnv(content).entries.find((candidate) => candidate.key === key);
  if (!found) throw new Error(`No entry for ${key}`);
  return found;
}

describe('parseEnv', () => {
  it('parses KEY=VALUE pairs', () => {
    expect(values('A=1\nB=two\nC=three four')).toEqual({ A: '1', B: 'two', C: 'three four' });
  });

  it('trims whitespace around keys, the equals sign, and unquoted values', () => {
    expect(values('  KEY  =  value  \n\tTAB\t=\tx\t')).toEqual({ KEY: 'value', TAB: 'x' });
  });

  it('strips the export prefix', () => {
    expect(values('export FOO=bar\nexport   BAZ=qux')).toEqual({ FOO: 'bar', BAZ: 'qux' });
  });

  it('does not mistake keys that start with "export" for the prefix', () => {
    expect(values('exported=1\nEXPORT_DIR=/tmp')).toEqual({ exported: '1', EXPORT_DIR: '/tmp' });
  });

  it('accepts keys containing dots and dashes', () => {
    expect(values('app.name=x\nmy-key=y\n_PRIVATE=z')).toEqual({ 'app.name': 'x', 'my-key': 'y', _PRIVATE: 'z' });
  });

  it('ignores blank lines and full-line comments', () => {
    const result = parseEnv('# comment\n\n   # indented comment\nA=1\n\n');
    expect(result.entries.map((e) => e.key)).toEqual(['A']);
    expect(result.errors).toEqual([]);
  });

  it('strips inline comments from unquoted values', () => {
    expect(values('A=value # comment\nB=value\t# tab comment\nC=a b # c')).toEqual({ A: 'value', B: 'value', C: 'a b' });
    expect(entry('A=value   #  the note ', 'A').inlineComment).toBe('the note');
  });

  it('keeps # characters that are not preceded by whitespace', () => {
    expect(values('URL=https://example.com/#anchor\nCOLOR=a#b')).toEqual({
      URL: 'https://example.com/#anchor',
      COLOR: 'a#b',
    });
  });

  it('treats a # at the start of an unquoted value as a comment', () => {
    expect(values('EMPTY=#only a comment')).toEqual({ EMPTY: '' });
    expect(entry('EMPTY=#only a comment', 'EMPTY').inlineComment).toBe('only a comment');
  });

  it('handles empty values', () => {
    expect(values("A=\nB=\"\"\nC=''\nD= # note\nE=``")).toEqual({ A: '', B: '', C: '', D: '', E: '' });
  });

  it('applies escapes in double-quoted values', () => {
    const content = [
      String.raw`NEWLINE="line1\nline2"`,
      String.raw`TAB="a\tb"`,
      String.raw`CR="a\rb"`,
      String.raw`QUOTE="say \"hi\""`,
      String.raw`BACKSLASH="back\\slash"`,
      String.raw`UNKNOWN="keep \x as is"`,
    ].join('\n');
    expect(values(content)).toEqual({
      NEWLINE: 'line1\nline2',
      TAB: 'a\tb',
      CR: 'a\rb',
      QUOTE: 'say "hi"',
      BACKSLASH: 'back\\slash',
      UNKNOWN: String.raw`keep \x as is`,
    });
  });

  it('takes single-quoted and backtick-quoted values literally', () => {
    const content = [String.raw`SINGLE='no \n escapes # here'`, 'BACKTICK=`also "literal" # too`'].join('\n');
    expect(values(content)).toEqual({
      SINGLE: String.raw`no \n escapes # here`,
      BACKTICK: 'also "literal" # too',
    });
  });

  it('reads inline comments after a closing quote', () => {
    const parsed = entry('A="x # not a comment"   # real comment', 'A');
    expect(parsed.value).toBe('x # not a comment');
    expect(parsed.inlineComment).toBe('real comment');
    expect(parsed.quote).toBe('double');
  });

  it('supports multiline double-quoted values', () => {
    const result = parseEnv('A="first\nsecond # still value\nthird"\nB=after');
    expect(result.errors).toEqual([]);
    expect(result.entries).toMatchObject([
      { key: 'A', value: 'first\nsecond # still value\nthird', line: 1, endLine: 3 },
      { key: 'B', value: 'after', line: 4, endLine: 4 },
    ]);
  });

  it('supports multiline single-quoted and backtick-quoted values', () => {
    expect(values("KEY='-----BEGIN-----\nabc\n-----END-----'\nT=`a\nb`")).toEqual({
      KEY: '-----BEGIN-----\nabc\n-----END-----',
      T: 'a\nb',
    });
  });

  it('handles CRLF line endings and a UTF-8 byte order mark', () => {
    expect(values('﻿A=1\r\nB="x\r\ny"\r\nC=3\r\n')).toEqual({ A: '1', B: 'x\ny', C: '3' });
  });

  it('reports invalid lines without echoing their content', () => {
    const result = parseEnv('GOOD=1\nthis is not valid\n=novalue\n1BAD=x\nexport\nNOEQUALS');
    expect(result.entries.map((e) => e.key)).toEqual(['GOOD']);
    expect(result.errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6]);
    for (const error of result.errors) {
      expect(error.message).toBe('Invalid line: expected KEY=VALUE');
    }
  });

  it('reports unterminated quotes and keeps parsing the following lines', () => {
    const result = parseEnv('A="never closed\nB=2');
    expect(result.errors).toEqual([{ line: 1, message: 'Unterminated double-quoted value for A' }]);
    expect(values('A="never closed\nB=2')).toEqual({ B: '2' });
  });

  it('reports unexpected text after a closing quote but keeps the value', () => {
    const result = parseEnv('A="x" trailing');
    expect(result.errors).toEqual([{ line: 1, message: 'Unexpected characters after the closing quote of A' }]);
    expect(result.entries[0]?.value).toBe('x');
  });

  it('records line numbers and quote styles', () => {
    const result = parseEnv("# c\nA=1\nB='2'\n\nC=`3`");
    expect(result.entries.map(({ key, line, quote }) => ({ key, line, quote }))).toEqual([
      { key: 'A', line: 2, quote: 'none' },
      { key: 'B', line: 3, quote: 'single' },
      { key: 'C', line: 5, quote: 'backtick' },
    ]);
  });

  it('attaches the comment lines directly above an entry', () => {
    const content = '# header\n\n# About A\n# @type=number\nA=1\nB=2\n# dangling\n\nC=3';
    expect(entry(content, 'A').leadingComments).toEqual(['About A', '@type=number']);
    expect(entry(content, 'B').leadingComments).toEqual([]);
    expect(entry(content, 'C').leadingComments).toEqual([]);
  });

  it('never throws on arbitrary input', () => {
    for (const input of ['', '\n\n', '"', '=', '===', 'A="', "A='\n", '﻿', '#', 'A=`']) {
      expect(() => parseEnv(input)).not.toThrow();
    }
  });
});

describe('toEntryMap and findDuplicateKeys', () => {
  it('lets later definitions win and reports every duplicate line', () => {
    const { entries } = parseEnv('A=1\nB=2\nA=3\nC=4\nA=5');
    expect(toEntryMap(entries).get('A')?.value).toBe('5');
    expect(findDuplicateKeys(entries)).toEqual(new Map([['A', [1, 3, 5]]]));
  });

  it('returns an empty map when there are no duplicates', () => {
    expect(findDuplicateKeys(parseEnv('A=1\nB=2').entries).size).toBe(0);
  });
});
