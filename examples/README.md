# Examples

Sample files for trying envguard. All values are placeholders; none of them is a real credential.

| File                    | Purpose                                                                 |
| ----------------------- | ----------------------------------------------------------------------- |
| `.env.example`          | A documented schema using `@type`, `@optional`, and `@enum` annotations |
| `valid.env`             | Passes `check --strict` (shows quotes, `export`, multiline values)      |
| `invalid.env`           | Fails `check` with one of each kind of problem                          |
| `scan-demo/config.js`   | Contains a made-up, credential-shaped string for `scan` to report      |

Run these from the repository root (use `node dist/cli.js` instead of `envguard` after `npm run build`):

```bash
# Exit code 0
envguard check --env examples/valid.env --example examples/.env.example --strict

# Exit code 1: invalid enum, port, boolean, URL, integer, email, JSON; missing and empty values
envguard check --env examples/invalid.env --example examples/.env.example

# Also reports LEGACY_TIMEOUT as undocumented
envguard check --env examples/invalid.env --example examples/.env.example --strict

# Exit code 1: one generic-secret finding, shown as a masked preview
envguard scan --path examples/scan-demo

# Generate a template from a .env file
envguard init --env examples/valid.env --output /tmp/generated.env.example --force
```

The files are named `valid.env` and `invalid.env` (rather than `.env`) because the repository's
`.gitignore` ignores `.env` files, as yours should.
