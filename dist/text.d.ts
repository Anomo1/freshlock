/**
 * Text from a download, a file name or data.lock can end up in a terminal, a CI log or a
 * pull request. This keeps it on one line, without control characters, and not too long.
 */
export declare function clean(value: unknown, limit?: number): string;
/**
 * A command to copy, or null if a part could mean something to bash, PowerShell or cmd.
 * No way of quoting is safe in all three.
 */
export declare function command(...parts: string[]): string | null;
