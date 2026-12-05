# envguard-cli

[![CI](https://github.com/zubayernibir6-code/envguard-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/zubayernibir6-code/envguard-cli/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org)

A lightweight, zero-dependency CLI that validates `.env` files against `.env.example`,
type-checks their values, and catches accidentally committed secrets — locally and in CI.

```console
$ envguard check
envguard check .env against .env.example

  ✖ APP_NAME  is required but missing from .env  [.env.example:6]
  ✖ PORT      has an invalid value: expected a port number (1-65535)  [.env:3]

✖ 2 errors (12 variables documented, 11 variables defined)
```

## Features

- **`envguard check`**: finds missing variables, empty values, and (with `--strict`)
  undocumented variables by comparing `.env` with `.env.example`.
- **Inline schema annotations**: add `# @type=port`, `# @type=url`, `# @optional`,
  `# @enum=a,b` and more to `.env.example` comments, and values are validated against them.
- **`envguard scan`**: detects leaked AWS keys, GitHub tokens, Stripe keys, Slack tokens,
  Google API keys, npm tokens, private keys, and hard-coded high-entropy secrets.
  Honours `.gitignore`, skips binaries, and **only ever prints masked previews**.
- **`envguard init`**: generates a safe `.env.example` from an existing `.env`: values are
  stripped and `@type` annotations are inferred.
- **CI-friendly**: exit code `0` on success and `1` on any failure, plus `--json` reports.
- **Robust `.env` parsing**: quotes, escapes, multiline values, `export` prefixes,
  inline and full-line comments, empty values, CRLF line endings, and BOMs.
- **Safe by default**: variable values never appear in `check` output.
- **Zero runtime dependencies**: built only on Node.js built-ins (`node:fs`, `node:path`,
  `node:util`).

## Installation

Requires Node.js 20 or later. The package is published on npm as
[`@zubayernibir6/envguard-cli`](https://www.npmjs.com/package/@zubayernibir6/envguard-cli);
the command it installs is `envguard`.

```bash
# Run without installing
npx @zubayernibir6/envguard-cli check

# Or install globally to get the `envguard` command
npm install -g @zubayernibir6/envguard-cli

# Or add it to a project
npm install --save-dev @zubayernibir6/envguard-cli
```

<details>
<summary>Install from source</summary>

```bash
git clone https://github.com/zubayernibir6-code/envguard-cli.git
cd envguard-cli
npm ci
npm run build
npm link   # makes `envguard` available on your PATH
```

</details>

## Quick start

### 1. Create a `.env.example` from your `.env`

```console
$ envguard init
✔ Wrote .env.example with 12 variables (7 typed, 1 optional)
```

The generated file contains no values and no comments from your `.env`, only keys
and inferred annotations:

```dotenv
NODE_ENV=
PORT= # @type=port
DEBUG= # @type=boolean
DATABASE_URL= # @type=url
REDIS_URL= # @optional
API_KEY=
```

Review it, adjust the annotations, and commit it.

### 2. Validate `.env` against it

```bash
envguard check                                   # .env vs .env.example
envguard check --env .env.production --strict    # also fail on undocumented variables
envguard check --json                            # machine-readable report
```

### 3. Scan the project for leaked secrets

```console
$ envguard scan --path examples/scan-demo
envguard scan examples/scan-demo (1 file scanned)

  ✖ examples/scan-demo/config.js:6:12  generic-secret  Zx9f********C3

✖ 1 potential secret found in 1 file
  Remove and rotate real secrets. Mark false positives with an "envguard-ignore" comment on the line.
```

Try both commands against the bundled [examples](examples/):

```bash
envguard check --env examples/valid.env --example examples/.env.example --strict   # exit 0
envguard check --env examples/invalid.env --example examples/.env.example          # exit 1
envguard scan --path examples/scan-demo                                            # exit 1
```

## Commands

### `envguard check`

| Option             | Default        | Description                                                  |
| ------------------ | -------------- | ------------------------------------------------------------ |
| `--env <path>`     | `.env`         | Env file to validate                                         |
| `--example <path>` | `.env.example` | Example file that documents the expected variables           |
| `--strict`         |                | Also fail on variables that are not in the example file      |
| `--json`           |                | Print a JSON report instead of human-readable output         |

What `check` reports:

| Problem                                     | Severity | When                                          |
| ------------------------------------------- | -------- | --------------------------------------------- |
| Missing variable                            | error    | Required by `.env.example`, absent in `.env`  |
| Empty value                                 | error    | Required, but `KEY=` / `KEY=""`               |
| Invalid value                               | error    | Does not match its `@type` or `@enum`         |
| Undocumented variable                       | error    | Only with `--strict`                          |
| Invalid line / unterminated quote           | error    | Syntax errors in either file                  |
| Invalid annotation (e.g. `@type=nuber`)     | error    | Typos in `.env.example`                       |
| Duplicate key                               | warning  | A key is defined more than once (last wins)   |

### `envguard scan`

| Option          | Default | Description                                          |
| --------------- | ------- | ---------------------------------------------------- |
| `--path <path>` | `.`     | File or directory to scan                            |
| `--json`        |         | Print a JSON report instead of human-readable output |

When scanning a directory, `scan`:

- honours `.gitignore` files: the one in each scanned directory, plus those in parent
  directories up to the Git repository root (negations, `**`, anchored and
  directory-only patterns are supported);
- always skips `node_modules`, `.git`, and `dist`;
- skips binary files (by extension or content), files over 1 MiB, and symbolic links.

### `envguard init`

| Option            | Default        | Description                                    |
| ----------------- | -------------- | ---------------------------------------------- |
| `--env <path>`    | `.env`         | Source env file                                |
| `--output <path>` | `.env.example` | File to write                                  |
| `--force`         |                | Overwrite the output file if it already exists |

`init` never copies values or comments (comments often hold old, commented-out secrets),
keeps your blank-line grouping, infers `@type` annotations, and marks empty values
`@optional`, so `envguard check --strict` passes against the file it was generated from.
It refuses to overwrite an existing file without `--force` and refuses to write over the
source file.

## Schema annotations

Annotations live in `.env.example` comments, either inline after the value or on the
comment lines directly above the variable (with no blank line in between):

```dotenv
# Connection string for the primary database.
# @type=url
DATABASE_URL=postgres://user:pass@localhost:5432/app

PORT=3000 # @type=port
DEBUG=false # @type=boolean @optional
NODE_ENV=development # @enum=development,production,test
API_KEY=   # no annotation: required, any non-empty string
```

| Annotation       | Accepts                                                            | Example values                      |
| ---------------- | ------------------------------------------------------------------ | ----------------------------------- |
| `@type=string`   | Any non-empty value (the default)                                  | `hello`                             |
| `@type=number`   | Integers and decimals, optional sign and exponent                  | `42`, `-3.5`, `1e3`                 |
| `@type=integer`  | Whole numbers                                                      | `0`, `25`, `-7`                     |
| `@type=boolean`  | `true`/`false`, `1`/`0`, `yes`/`no`, `on`/`off` (case-insensitive) | `true`, `OFF`                       |
| `@type=url`      | Absolute URLs with a scheme and `://`                              | `https://api.example.com`, `redis://cache:6379` |
| `@type=port`     | Integers from 1 to 65535                                           | `8080`                              |
| `@type=email`    | Email addresses                                                    | `ops@example.com`                   |
| `@type=json`     | Any valid JSON                                                     | `{"beta":true}`, `[1,2]`            |
| `@optional`      | The variable may be missing or empty (validated when set)          |                                     |
| `@required`      | Undo an earlier `@optional` (variables are required by default)    |                                     |
| `@enum=a,b,c`    | One of the listed values (comma-separated, no spaces)              | `@enum=debug,info,warn,error`       |

Annotation names and types are case-insensitive. Unknown directives are ignored, so
comments can mention other tools; an unknown `@type` is reported as an error.

## `.env` syntax

envguard follows the conventions of the popular `dotenv` ecosystem:

```dotenv
# Full-line comment
PLAIN=value                    # inline comment (needs whitespace before #)
URL=https://example.com/#top   # '#' without leading whitespace is part of the value
export EXPORTED=value          # 'export ' prefix is allowed
EMPTY=
DOUBLE="escapes: \n \t \" \\"  # escapes are processed in double quotes
SINGLE='taken $literally \n'   # single quotes and backticks are literal
MULTILINE="first line
second line"
```

Variable expansion (`${OTHER}`) is not performed; values are checked as written.

## Secret detection rules

| Rule                    | Detects                                                                 |
| ----------------------- | ----------------------------------------------------------------------- |
| `aws-access-key-id`     | AWS access key IDs                                                      |
| `aws-secret-access-key` | 40-character values assigned to `aws_secret_access_key`                 |
| `github-token`          | GitHub personal, OAuth, app, refresh, and fine-grained tokens           |
| `stripe-secret-key`     | Stripe secret and restricted keys (live and test)                       |
| `slack-token`           | Slack bot, user, app, and legacy tokens                                 |
| `google-api-key`        | Google API keys                                                         |
| `npm-token`             | npm access tokens                                                       |
| `private-key`           | PEM / OpenSSH / PGP private key blocks                                  |
| `generic-secret`        | High-entropy values assigned to names like `API_KEY`, `SECRET`, `TOKEN`, `PASSWORD` |

Findings show `file:line:column`, the rule, and a masked preview such as `ghp_********x9`.
The full secret is never printed, and the mask has a fixed width so it does not reveal
the secret's length either.

The generic rule ignores values read from the environment (`process.env.X`), template
expressions (`${{ secrets.X }}`), placeholders (`your-api-key`, `changeme`, `example`),
and low-entropy strings. To suppress a false positive, add `envguard-ignore` anywhere
on the line:

```js
const fixture = 'not-a-real-token-1234567890'; // envguard-ignore
```

If `scan` finds a real secret, removing it from the file is not enough: **rotate it**,
because it may already be in your Git history.

## JSON output

`check --json`:

```json
{
  "ok": false,
  "envFile": ".env",
  "exampleFile": ".env.example",
  "strict": false,
  "summary": { "errors": 1, "warnings": 0, "documented": 12, "defined": 11 },
  "issues": [
    {
      "severity": "error",
      "code": "missing",
      "key": "APP_NAME",
      "message": "is required but missing from .env",
      "file": ".env.example",
      "line": 6
    }
  ]
}
```

Issue codes: `missing`, `empty`, `invalid_value`, `undocumented`, `duplicate`,
`parse_error`, `schema_error`.

`scan --json`:

```json
{
  "ok": false,
  "path": "examples/scan-demo",
  "filesScanned": 1,
  "filesSkipped": 0,
  "findings": [
    {
      "file": "examples/scan-demo/config.js",
      "line": 6,
      "column": 12,
      "rule": "generic-secret",
      "description": "Hard-coded secret assigned to a secret-like name",
      "preview": "Zx9f********C3"
    }
  ]
}
```

If a file or path is missing, `--json` still prints JSON: `{ "ok": false, "error": "..." }`.

## Exit codes

| Code | Meaning                                                                    |
| ---- | -------------------------------------------------------------------------- |
| `0`  | All checks passed (warnings such as duplicate keys do not fail the run)    |
| `1`  | Validation failed, secrets were found, a file was missing, or the command line was invalid |

## Using envguard in GitHub Actions

```yaml
# .github/workflows/envguard.yml
name: envguard

on:
  push:
    branches: [main]
  pull_request:

jobs:
  envguard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Scan for committed secrets
        run: npx --yes @zubayernibir6/envguard-cli@0.1.0 scan

      - name: Validate the test environment against .env.example
        run: npx --yes @zubayernibir6/envguard-cli@0.1.0 check --env .env.test --example .env.example --strict
```

Pin a version (as above) for reproducible builds. Add `--json > report.json` to a step
to keep a machine-readable report as a build artifact.

To run the scan before every commit, add it to a Git hook, for example with
[husky](https://typicode.github.io/husky/):

```bash
echo "npx envguard scan" > .husky/pre-commit
```

## Programmatic API

The functions behind the CLI are exported for use in scripts and tools:

```ts
import { readFileSync } from 'node:fs';
import { checkEnv, generateExample, scanPath } from '@zubayernibir6/envguard-cli';

const result = checkEnv(readFileSync('.env', 'utf8'), readFileSync('.env.example', 'utf8'), {
  strict: true,
});
if (!result.ok) console.error(result.issues);

const { findings } = scanPath('src');
const { content } = generateExample(readFileSync('.env', 'utf8'));
```

Type definitions are included.

## Development

```bash
npm ci              # install dependencies
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint (typescript-eslint, type-checked rules)
npm test            # Vitest
npm run build       # compile to dist/
node dist/cli.js --help
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines, [SECURITY.md](SECURITY.md) to report a
vulnerability, and [CHANGELOG.md](CHANGELOG.md) for release notes.

## License

[MIT](LICENSE) © 2026 Talha Zubayer
