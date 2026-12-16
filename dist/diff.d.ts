import type { NormalizeMode } from "./lockfile.js";
export interface Diff {
    /** What is counted: "rows", "entries", "lines" or "bytes". */
    unit: string;
    before: number;
    after: number;
    added: string[];
    removed: string[];
    /** Each field is described in words, e.g. "population 331 → 334". */
    changed: {
        name: string;
        fields: string[];
    }[];
}
export declare function diffContent(before: Buffer, after: Buffer, mode: NormalizeMode): Diff;
/** Share of the old content that is still there, from 0 to 1. */
export declare function overlap(diff: Diff): number;
export declare function summarize({ unit, before, after, added, removed, changed }: Diff): string;
export interface DiffLine {
    sign: "+" | "-" | "~";
    text: string;
}
/** The changes one by one, at most `limit` of each sort. */
export declare function listChanges(diff: Diff, limit: number): DiffLine[];
