# CLAUDE.md

Guidance for Claude Code (and other contributors) working in this repository.

## Project

`envguard-cli` is a zero-runtime-dependency TypeScript CLI (binary: `envguard`). The GitHub
repository is `Nibir-tech/envguard-cli`; the npm package is `@zubayernibir6/envguard-cli`. The
repository owner and the npm scope intentionally differ: do not "fix" one to match the other.
It provides:

- `check`: validates a `.env` file against `.env.example`, including inline schema annotations
- `scan`: finds accidentally committed secrets and prints masked previews only
- `init`: generates a value-free `.env.example` from a `.env` file

ESM only (`"type": "module"`), Node.js >= 20, compiled with `tsc` to `dist/`.

Packaging rules: keep `"bin": { "envguard": "dist/cli.js" }` without a leading `./` (npm 11
otherwise warns that the bin was "invalid and removed"), keep `publishConfig.access` set to
`public` (scoped packages are private by default), and keep LF line endings
(`.gitattributes` plus `"newLine": "lf"` in the tsconfigs) so the shebang never gets a CR.

## Commands

```bash
npm ci               # install (package-lock.json is committed; keep it in sync)
npm run typecheck    # tsc --noEmit over src/, tests/, vitest.config.ts
npm run lint         # ESLint 9 flat config, typescript-eslint strict + stylistic type-checked
npm test             # vitest run (tests/**/*.test.ts)
npm run build        # clean, tsc -p tsconfig.build.json, chmod +x dist/cli.js
node dist/cli.js --help
```

All four checks (typecheck, lint, test, build) must pass with zero errors and warnings.
CI (`.github/workflows/ci.yml`) runs them on Node.js 20 and 22, then smoke-tests `dist/cli.js`
against `examples/` and runs `envguard scan` on `src/` and `tests/`.

## Architecture

```
src/
  cli.ts              Entry point (#!/usr/bin/env node). Calls run() and sets process.exitCode.
  run.ts              Argument dispatch, global help/version, error-to-exit-code mapping. Never throws.
  io.ts               CliIO interface (injected stdout/stderr/cwd/color), ANSI palette, color detection.
  errors.ts           UsageError (bad CLI usage) and EnvguardError (expected runtime failure + hint).
  version.ts          Reads the version from ../package.json (works from src/ and dist/).
  parser.ts           .env parser: quotes, escapes, multiline, export, comments. Returns entries + errors.
  schema.ts           @type / @optional / @required / @enum annotations and value validators.
  infer.ts            Type inference used by init (must only infer types that accept the value).
  check.ts            Pure checkEnv(envContent, exampleContent, options) -> CheckResult.
  init.ts             Pure generateExample(envContent) -> GenerateResult.
  scan/rules.ts       Secret rules (regex + optional validator) and the generic-secret heuristics.
  scan/mask.ts        maskSecret(): fixed-width masked previews.
  scan/gitignore.ts   Minimal .gitignore parser/matcher (negation, **, anchoring, dir-only).
  scan/scanner.ts     scanText() and scanPath(): directory walk, skips, de-duplication of findings.
  commands/*.ts       CLI glue per command: flag parsing (node:util parseArgs), file IO, formatting.
  index.ts            Public programmatic API.
tests/                Vitest unit and in-process CLI integration tests (runCli helper in helpers.ts).
examples/             Sample .env / .env.example files and a scan demo used by tests and CI.
```

Design rules:

- Core modules (`parser`, `schema`, `check`, `init`, `scan/*`) are pure or take explicit paths;
  only `commands/*` and `cli.ts` touch process state. Commands receive a `CliIO` so tests can
  capture output without spawning processes.
- Exit codes: `0` success, `1` for validation failures, findings, missing files, and usage errors.
  `run()` converts `UsageError`/`EnvguardError` into messages on stderr.
- `--json` output goes to stdout, is never colored, and is also used for runtime errors.
- Never print secret material: `check` messages never include values, `scan` only prints
  `maskSecret()` previews, and parse errors never echo the offending line.
- No runtime dependencies. Use Node.js built-ins.

## Testing conventions

- **Never commit realistic provider secrets or prefixes** (for example the literal GitHub,
  AWS, or Stripe token prefixes, or real PEM headers) in `tests/` or `examples/`: GitHub
  push protection will block the push. Build synthetic tokens at runtime with
  `tests/fixtures/tokens.ts` (prefixes are split and joined) and write files to temp
  directories via `createTempDir()`.
- A CLI test asserts that `envguard scan` finds nothing in `src/` and `tests/`; keep it green.
- Prefer in-process CLI tests through `runCli()`; the built binary is smoke-tested in CI.
