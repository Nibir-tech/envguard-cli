---
name: Bug report
about: Report something that does not work as expected
title: 'bug: '
labels: bug
assignees: ''
---

<!--
⚠️ Never paste real secrets, tokens, or .env values. Replace them with placeholders.
To report a security vulnerability, follow SECURITY.md instead of opening an issue.
-->

## Description

A clear and concise description of the bug.

## Steps to reproduce

1. Create these files (use placeholder values):

   `.env.example`

   ```dotenv
   PORT=3000 # @type=port
   ```

   `.env`

   ```dotenv
   PORT=8080
   ```

2. Run: `envguard check ...`

## Expected behavior

What you expected to happen.

## Actual behavior

What actually happened. Paste the output (and exit code: `echo $?`).

```text

```

## Environment

- envguard version (`envguard --version`):
- Node.js version (`node --version`):
- Operating system:
- Installed via (npx / global / project dependency / source):

## Additional context

Anything else that might help.
