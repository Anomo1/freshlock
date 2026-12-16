import type { NormalizeMode } from "./lockfile.js";
export type Row = Record<string, unknown>;
/** A data file seen as rows, a map of named values, lines of text, or none of these. */
export type Table = {
    kind: "rows";
    rows: Row[];
    columns?: string[];
    rest: Row;
} | {
    kind: "map";
    map: Row;
} | {
    kind: "lines";
    lines: string[];
} | {
    kind: "binary";
    size: number;
};
export declare const isObject: (value: unknown) => value is Row;
/** RFC 4180: quoted fields may hold separators, quotes and line breaks. */
export declare function parseCsv(text: string): string[][];
/** Reads two versions of a file in the same way, so that they can be compared. */
export declare function toTables(before: Buffer, after: Buffer, mode: NormalizeMode): [Table, Table];
export declare function sizeOf(table: Table): number;
export declare function unitOf(table: Table): string;
