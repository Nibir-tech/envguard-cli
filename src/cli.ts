#!/usr/bin/env node
import { createProcessIO } from './io.js';
import { run } from './run.js';

// Exit quietly when the output is piped into a command that closes early (e.g. `| head`).
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EPIPE') process.exit(process.exitCode ?? 0);
  throw error;
});

process.exitCode = run(process.argv.slice(2), createProcessIO());
