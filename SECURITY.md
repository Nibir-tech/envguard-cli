# Security Policy

envguard-cli is a security tool, so we take vulnerabilities in it seriously.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | Yes       |

## Reporting a vulnerability

**Please do not report security vulnerabilities through public GitHub issues, discussions,
or pull requests.**

Report them privately through GitHub's
[private vulnerability reporting](https://github.com/zubayernibir6-code/envguard-cli/security/advisories/new)
(**Security** tab → **Report a vulnerability**).

Please include:

- a description of the issue and its impact;
- the envguard version, Node.js version, and operating system;
- steps or a minimal reproduction (with **synthetic** secrets only, never real ones);
- any suggested fix, if you have one.

You can expect an acknowledgement within 5 business days. We will keep you informed while
we investigate, agree on a disclosure timeline with you, and credit you in the release
notes unless you prefer to stay anonymous.

## Scope

Examples of issues we consider security vulnerabilities:

- envguard printing, logging, or writing a secret value in full (for example in `check`
  output, scan previews, JSON reports, or error messages);
- `envguard init` copying secret values or comments into the generated `.env.example`;
- `envguard scan` reading files outside the requested path (for example by following
  symbolic links);
- denial of service through crafted input (for example catastrophic regular expression
  backtracking).

A secret that `envguard scan` fails to detect is a detection gap rather than a vulnerability.
Please report it as a regular issue, using a synthetic example of the token format.

## If envguard finds a real secret in your project

Removing the secret from the file is not enough. Treat it as compromised:

1. Revoke or rotate the credential with its provider immediately.
2. Remove it from your Git history if it was committed (for example with
   `git filter-repo`), and coordinate with your team before force-pushing.
3. Load secrets from the environment or a secret manager instead of hard-coding them.
