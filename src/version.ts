import { readFileSync } from 'node:fs';

let cachedVersion: string | undefined;

/**
 * Read the version from the package's own `package.json`.
 * Works from both `src/` (tests) and `dist/` (published build), which sit one level below it.
 */
export function getVersion(): string {
  if (cachedVersion === undefined) {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    const pkg: unknown = JSON.parse(raw);
    cachedVersion =
      typeof pkg === 'object' && pkg !== null && 'version' in pkg && typeof pkg.version === 'string'
        ? pkg.version
        : '0.0.0';
  }
  return cachedVersion;
}
