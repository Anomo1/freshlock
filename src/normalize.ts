import { createHash } from "node:crypto";
import type { NormalizeMode } from "./lockfile.js";

/** A whole number too large for JavaScript, kept as written so a change in it is not lost. */
class BigNumber {
  constructor(readonly source: string) {}
  toString(): string {
    return this.source;
  }
}

export function parseJson(content: Buffer): unknown {
  const keepBigNumbers = (_key: string, value: unknown, context?: { source?: string }) =>
    typeof value === "number" && !Number.isSafeInteger(value) && /^-?\d+$/.test(context?.source ?? "")
      ? new BigNumber(context!.source!)
      : value;
  return JSON.parse(content.toString("utf8").replace(/^\uFEFF/, ""), keepBigNumbers);
}

/** JSON with sorted keys and no whitespace, so neither ever counts as a change. */
export function stableStringify(value: unknown): string {
  if (value instanceof BigNumber) return value.source;
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, inner]) => `${JSON.stringify(key)}:${stableStringify(inner)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value);
}

export function detectNormalize(file: string): NormalizeMode {
  if (/\.(json|geojson)$/i.test(file)) return "json";
  if (/\.(csv|tsv)$/i.test(file)) return "csv";
  return "bytes";
}

const sha256 = (content: Buffer | string) => "sha256-" + createHash("sha256").update(content).digest("hex");

function withoutLastNewlines(text: string): string {
  let end = text.length;
  while (text[end - 1] === "\n") end--;
  return text.slice(0, end);
}

export const isBinary = (content: Buffer) => content.subarray(0, 8000).includes(0);

/**
 * All hashes under which this content counts as the same, the one to store first.
 * Git may rewrite the line endings of a text file on checkout: that is not an edit.
 */
export function fingerprints(content: Buffer, mode: NormalizeMode): string[] {
  if (mode === "json") {
    const hash = sha256(stableStringify(parseJson(content)));
    // Version 0.1 rounded large whole numbers. Its lock files stay valid.
    const rounded = sha256(stableStringify(JSON.parse(content.toString("utf8").replace(/^﻿/, ""))));
    return [...new Set([hash, rounded])];
  }
  if (mode === "csv") return [sha256(withoutLastNewlines(content.toString("utf8").replace(/\r\n/g, "\n")))];
  if (isBinary(content)) return [sha256(content)];
  // latin1 keeps every byte as it is, whatever the real encoding.
  const unix = content.toString("latin1").replace(/\r\n/g, "\n");
  const windows = unix.replace(/\n/g, "\r\n");
  return [...new Set([content, Buffer.from(unix, "latin1"), Buffer.from(windows, "latin1")].map(sha256))];
}

export const hashContent = (content: Buffer, mode: NormalizeMode): string => fingerprints(content, mode)[0]!;
