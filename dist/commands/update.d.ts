import { type Diff } from "../diff.js";
import { type Examined } from "../examine.js";
import { type FetchOptions } from "../fetch.js";
export type UpdateOutcome = "updated" | "restored" | "unchanged" | "refused" | "protected" | "failed";
export interface UpdateResult {
    file: string;
    source: string;
    outcome: UpdateOutcome;
    detail?: string;
    diff?: Diff;
    /** The source itself is gone, so waiting will not help. */
    gone?: boolean;
    /** data.lock needs to be saved, also if the file stays the same. */
    renew?: boolean;
}
export interface UpdateOptions extends FetchOptions {
    files?: string[];
    /** Accept suspicious downloads and overwrite edits made here. */
    force?: boolean;
    dryRun?: boolean;
}
export declare const needsAttention: ({ outcome }: UpdateResult) => boolean;
export declare const changedFile: ({ outcome }: UpdateResult) => boolean;
/** Somebody changed the file here, and not to what upstream has. */
export declare const isOwnEdit: ({ here, upstream }: Examined) => boolean;
export declare function runUpdate(dir: string, options?: UpdateOptions): Promise<UpdateResult[]>;
export declare function printUpdate(results: UpdateResult[], dryRun?: boolean): void;
