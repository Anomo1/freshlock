import type { NormalizeMode } from "./lockfile.js";
/**
 * Why a download should not replace the data, or null if it looks right.
 * A server that answers 200 can still send a login page, half a file or nothing.
 */
export declare function findProblem(file: string, mode: NormalizeMode, next: Buffer, current: Buffer | null): string | null;
