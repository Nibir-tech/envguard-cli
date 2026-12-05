/** Invalid command-line usage (unknown command, unknown flag, missing value...). */
export class UsageError extends Error {
  /** Command whose help should be suggested, if any. */
  readonly command: string | undefined;

  constructor(message: string, command?: string) {
    super(message);
    this.name = 'UsageError';
    this.command = command;
  }
}

/** An expected runtime failure with a user-facing message (missing file, existing output...). */
export class EnvguardError extends Error {
  /** Optional follow-up suggestion shown below the message. */
  readonly hint: string | undefined;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = 'EnvguardError';
    this.hint = hint;
  }
}
