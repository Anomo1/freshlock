import { stableStringify } from "./normalize.js";

/**
 * Text from a download, a file name or data.lock can end up in a terminal, a CI log or a
 * pull request. This keeps it on one line, without control characters, and not too long.
 */
export function clean(value: unknown, limit = 120): string {
  const text = value === undefined ? "nothing" : typeof value === "string" ? value : stableStringify(value);
  const flat = text.slice(0, limit * 4).replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  return flat === "" ? '""' : flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

/**
 * A command to copy, or null if a part could mean something to bash, PowerShell or cmd.
 * No way of quoting is safe in all three.
 */
export function command(...parts: string[]): string | null {
  return parts.every((part) => /^[\w./:@+,=-]+$/.test(part)) ? ["freshlock", ...parts].join(" ") : null;
}
