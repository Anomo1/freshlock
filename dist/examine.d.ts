import { type Diff } from "./diff.js";
import { type FetchOptions } from "./fetch.js";
import { type DatasetEntry, type NormalizeMode } from "./lockfile.js";
export interface Examined {
    mode: NormalizeMode;
    /** Absolute path of the file. */
    path: string;
    /** The file here compared with data.lock. "broken": it cannot be read as its type. */
    here: "intact" | "edited" | "broken" | "missing";
    /** A download that passed the checks. */
    upstream?: {
        content: Buffer;
        hash: string;
        sameAsHere: boolean;
    };
    /** Why there is no usable upstream. "gone": waiting will not help. */
    problem?: {
        kind: "unreachable" | "gone" | "suspicious";
        text: string;
    };
    /** What would change here by taking upstream. */
    diff?: Diff;
}
export interface ExamineOptions extends FetchOptions {
    offline?: boolean;
    /** Accept a download that looks wrong. */
    force?: boolean;
}
/** Looks at one locked file and its upstream. Changes nothing. */
export declare function examine(dir: string, file: string, entry: DatasetEntry, options: ExamineOptions): Promise<Examined>;
