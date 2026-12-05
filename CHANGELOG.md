# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-12-05

### Changed

- The GitHub repository moved from `zubayernibir6-code/envguard-cli` to
  [`Nibir-tech/envguard-cli`](https://github.com/Nibir-tech/envguard-cli). The `repository`,
  `homepage`, and `bugs` metadata, the documentation links, and the link in the header that
  `envguard init` writes now point to the new location. The npm package name
  (`@zubayernibir6/envguard-cli`) and the `envguard` command are unchanged.

## [0.1.0] - 2026-12-05

First public release, published on npm as `@zubayernibir6/envguard-cli` (the installed
command is `envguard`).

### Added

- `envguard check`: validates a `.env` file against `.env.example` and reports missing
  variables, empty values, values that do not match their annotations, syntax errors, and
  duplicate keys. `--strict` also fails on undocumented variables. Values are never printed.
- Inline schema annotations in `.env.example` comments: `@type=string|number|integer|boolean|url|port|email|json`,
  `@optional`, `@required`, and `@enum=a,b,c`.
- `.env` parser supporting single, double, and backtick quotes, escape sequences, multiline
  values, `export` prefixes, inline and full-line comments, empty values, CRLF line endings,
  and byte order marks.
- `envguard scan`: detects AWS access keys and secret keys, GitHub tokens, Stripe keys, Slack
  tokens, Google API keys, npm tokens, private key blocks, and high-entropy secrets assigned to
  secret-like names. Honours `.gitignore` files (including parent directories up to the repository
  root), always skips `node_modules`, `.git`, and `dist`, skips binary and oversized files and
  symbolic links, and only prints fixed-width masked previews. Lines containing
  `envguard-ignore` are skipped.
- `envguard init`: generates a `.env.example` from an existing `.env`, stripping values and
  comments, preserving grouping, and inferring `@type` / `@optional` annotations. Refuses to
  overwrite existing files without `--force`.
- `--json` output for `check` and `scan`, `--help` / `-h`, `--version` / `-v`, typo suggestions
  for unknown commands, and CI-friendly exit codes (`0` pass, `1` failure).
- Programmatic API (`checkEnv`, `parseEnv`, `scanPath`, `scanText`, `generateExample`, and more)
  with TypeScript type definitions.
- LF line endings enforced through `.gitattributes` and the TypeScript `newLine` option, so
  builds made on Windows still produce a working `#!/usr/bin/env node` binary.

[Unreleased]: https://github.com/Nibir-tech/envguard-cli/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/Nibir-tech/envguard-cli/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/Nibir-tech/envguard-cli/releases/tag/v0.1.0
