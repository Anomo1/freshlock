export type NormalizeMode = "json" | "csv" | "bytes";
export interface DatasetEntry {
    /** Upstream URL the file was copied from. */
    source: string;
    /** Hash of the normalized content, e.g. "sha256-abc123…". */
    integrity: string;
    /** When the file was last known to match upstream. */
    fetchedAt: string;
    /** How far behind upstream the file may get, e.g. "30d". Absent: no limit. */
    maxAge?: string;
    /** How content is normalized before hashing. Default: from the file extension. */
    normalize?: NormalizeMode;
}
export interface Lockfile {
    version: 1;
    datasets: Record<string, DatasetEntry>;
}
export declare const LOCKFILE_NAME = "data.lock";
export declare const emptyLockfile: () => Lockfile;
export declare function readLockfile(dir: string): Lockfile | null;
export declare function writeLockfile(dir: string, lock: Lockfile): void;
/** The name a file has in data.lock: relative, with forward slashes. */
export declare function toLockName(dir: string, file: string): string;
/**
 * Absolute path of a locked file. data.lock can come from a stranger's pull request, so this
 * follows every link first and refuses paths that end up outside the project or inside .git.
 */
export declare function resolveInside(dir: string, file: string): string;
/** Writes next to the target and renames, so a crash never leaves half a file. */
export declare function writeSafely(path: string, content: Buffer | string): void;
