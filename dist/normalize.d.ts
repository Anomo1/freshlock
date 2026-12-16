import type { NormalizeMode } from "./lockfile.js";
export declare function parseJson(content: Buffer): unknown;
/** JSON with sorted keys and no whitespace, so neither ever counts as a change. */
export declare function stableStringify(value: unknown): string;
export declare function detectNormalize(file: string): NormalizeMode;
export declare const isBinary: (content: Buffer) => boolean;
/**
 * All hashes under which this content counts as the same, the one to store first.
 * Git may rewrite the line endings of a text file on checkout: that is not an edit.
 */
export declare function fingerprints(content: Buffer, mode: NormalizeMode): string[];
export declare const hashContent: (content: Buffer, mode: NormalizeMode) => string;
