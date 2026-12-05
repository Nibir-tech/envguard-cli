# Contributing to envguard-cli

Thanks for your interest in improving envguard-cli! Bug reports, feature ideas, documentation
fixes, and pull requests are all welcome.

By participating in this project you agree to abide by the [Code of Conduct](CODE_OF_CONDUCT.md).

## Reporting bugs and requesting features

- Search [existing issues](https://github.com/zubayernibir6-code/envguard-cli/issues) first.
- Use the **Bug report** or **Feature request** issue template.
- For bugs, include your envguard version (`envguard --version`), Node.js version, operating
  system, the exact command you ran, and a minimal `.env` / `.env.example` that reproduces it.
- **Never paste real secrets** into issues. Replace values with placeholders.
- Security vulnerabilities must be reported privately, as described in [SECURITY.md](SECURITY.md).

## Development setup

You need Node.js 20 or later and npm.

```bash
git clone https://github.com/zubayernibir6-code/envguard-cli.git
cd envguard-cli
npm ci
```

Useful scripts:

| Command              | What it does                                   |
| -------------------- | ---------------------------------------------- |
| `npm run typecheck`  | Type-check sources and tests with `tsc`        |
| `npm run lint`       | Lint with ESLint and typescript-eslint         |
| `npm test`           | Run the Vitest suite once                      |
| `npm run test:watch` | Run Vitest in watch mode                       |
| `npm run build`      | Compile to `dist/`                             |

Try your changes against the built CLI:

```bash
npm run build
node dist/cli.js check --env examples/valid.env --example examples/.env.example
node dist/cli.js scan --path examples/scan-demo
```

See [CLAUDE.md](CLAUDE.md) for an overview of the architecture.

## Making changes

1. Fork the repository and create a branch from `main` (for example `fix/parser-crlf`).
2. Make your change, with tests. Bug fixes should include a test that fails without the fix.
3. Make sure every check passes with zero errors and warnings:

   ```bash
   npm run typecheck && npm run lint && npm test && npm run build
   ```

4. Update `README.md` when you change user-facing behavior, and add an entry under
   `## [Unreleased]` in `CHANGELOG.md`.
5. Open a pull request and fill in the template.

### Guidelines

- Keep the CLI free of runtime dependencies; use Node.js built-in modules.
- Never print secret values: not in `check` output, scan reports, error messages, or logs.
- Keep exit codes stable: `0` for success, `1` for any failure.
- **Test fixtures must not contain realistic secrets.** Build synthetic tokens at runtime
  (see `tests/fixtures/tokens.ts`) and write them to temporary directories. Committing
  provider-shaped tokens will be blocked by GitHub push protection.
- New secret rules need tests for true positives *and* for look-alikes that must not match.

### Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add @type=duration annotation
fix: handle escaped quotes at end of multiline values
docs: clarify inline comment rules
test: cover nested .gitignore negation
```

## Releasing (maintainers)

1. Move the `Unreleased` changelog entries under a new version heading.
2. Bump `version` in `package.json` (`npm version <patch|minor|major>`).
3. Run `npm publish --dry-run` and confirm there are no warnings, then push the tag and run
   `npm publish`. `prepublishOnly` runs every check and the build first. The package is
   scoped (`@zubayernibir6/envguard-cli`); `publishConfig.access` makes it public.
