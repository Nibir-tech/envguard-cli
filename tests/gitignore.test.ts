import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isIgnored, parseGitignore, type IgnoreFile } from '../src/scan/gitignore.js';

const BASE = resolve('/', 'repo');

function ignoreFile(content: string, base: string = BASE): IgnoreFile {
  return { base, rules: parseGitignore(content) };
}

function ignored(content: string, relativePath: string, isDirectory = false): boolean {
  return isIgnored([ignoreFile(content)], join(BASE, ...relativePath.split('/')), isDirectory);
}

describe('parseGitignore', () => {
  it('skips blank lines and comments', () => {
    expect(parseGitignore('\n# a comment\n   \n\t\n')).toEqual([]);
  });

  it('records negation, directory-only, and anchoring flags', () => {
    expect(parseGitignore('!keep.txt\nbuild/\n/root.txt\ndocs/*.md').map(({ negate, directoryOnly, anchored }) => ({ negate, directoryOnly, anchored }))).toEqual([
      { negate: true, directoryOnly: false, anchored: false },
      { negate: false, directoryOnly: true, anchored: false },
      { negate: false, directoryOnly: false, anchored: true },
      { negate: false, directoryOnly: false, anchored: true },
    ]);
  });
});

describe('isIgnored', () => {
  it('matches patterns without a slash against the basename at any depth', () => {
    expect(ignored('*.log', 'debug.log')).toBe(true);
    expect(ignored('*.log', 'a/b/debug.log')).toBe(true);
    expect(ignored('*.log', 'debug.txt')).toBe(false);
    expect(ignored('secrets', 'deep/secrets', true)).toBe(true);
  });

  it('anchors patterns containing a slash to the .gitignore directory', () => {
    expect(ignored('/build', 'build', true)).toBe(true);
    expect(ignored('/build', 'src/build', true)).toBe(false);
    expect(ignored('docs/*.md', 'docs/a.md')).toBe(true);
    expect(ignored('docs/*.md', 'other/docs/a.md')).toBe(false);
    expect(ignored('docs/*.md', 'docs/sub/a.md')).toBe(false);
  });

  it('applies trailing-slash patterns to directories only', () => {
    expect(ignored('logs/', 'logs', true)).toBe(true);
    expect(ignored('logs/', 'logs', false)).toBe(false);
    expect(ignored('logs/', 'nested/logs', true)).toBe(true);
  });

  it('supports negation, with the last matching rule winning', () => {
    const content = '*.env\n!example.env';
    expect(ignored(content, 'prod.env')).toBe(true);
    expect(ignored(content, 'example.env')).toBe(false);
    expect(ignored('!example.env\n*.env', 'example.env')).toBe(true);
  });

  it('supports ** patterns', () => {
    expect(ignored('**/secrets', 'secrets', true)).toBe(true);
    expect(ignored('**/secrets', 'a/b/secrets', true)).toBe(true);
    expect(ignored('a/**/b', 'a/b')).toBe(true);
    expect(ignored('a/**/b', 'a/x/y/b')).toBe(true);
    expect(ignored('a/**', 'a/x/y.txt')).toBe(true);
    expect(ignored('a/**', 'b/x.txt')).toBe(false);
  });

  it('supports ? wildcards and character classes', () => {
    expect(ignored('file?.txt', 'file1.txt')).toBe(true);
    expect(ignored('file?.txt', 'file10.txt')).toBe(false);
    expect(ignored('[abc].js', 'b.js')).toBe(true);
    expect(ignored('[abc].js', 'd.js')).toBe(false);
    expect(ignored('[!abc].js', 'd.js')).toBe(true);
    expect(ignored('[0-9].txt', '7.txt')).toBe(true);
  });

  it('treats regex metacharacters and escaped characters literally', () => {
    expect(ignored('a+b(1).txt', 'a+b(1).txt')).toBe(true);
    expect(ignored('a.txt', 'abtxt')).toBe(false);
    expect(ignored('\\#notes', '#notes')).toBe(true);
    expect(ignored('\\!important', '!important')).toBe(true);
  });

  it('matches paths relative to the directory of each .gitignore file', () => {
    const nested = ignoreFile('/local.txt', join(BASE, 'sub'));
    expect(isIgnored([nested], join(BASE, 'local.txt'), false)).toBe(false);
    expect(isIgnored([nested], join(BASE, 'sub', 'local.txt'), false)).toBe(true);
    expect(isIgnored([nested], join(BASE, 'sub', 'deeper', 'local.txt'), false)).toBe(false);
  });

  it('lets nested .gitignore files override their parents', () => {
    const files = [ignoreFile('*.txt'), ignoreFile('!keep.txt', join(BASE, 'sub'))];
    expect(isIgnored(files, join(BASE, 'sub', 'keep.txt'), false)).toBe(false);
    expect(isIgnored(files, join(BASE, 'keep.txt'), false)).toBe(true);
    expect(isIgnored(files, join(BASE, 'sub', 'other.txt'), false)).toBe(true);
  });
});
