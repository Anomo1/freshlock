import { type Diff } from "../diff.js";
import { type FetchOptions } from "../fetch.js";
import { type DatasetStatus } from "../status.js";
export interface CheckOptions extends FetchOptions {
    strict?: boolean;
    /** Do not ask upstream: only check the files here and their age. */
    offline?: boolean;
}
export interface CheckResult {
    file: string;
    status: DatasetStatus;
    failed: boolean;
    ageDays: number;
    maxAge?: string;
    detail?: string;
    diff?: Diff;
}
export declare function runCheck(dir: string, options?: CheckOptions): Promise<CheckResult[]>;
export declare const countFailures: (results: CheckResult[]) => number;
export declare function printCheck(results: CheckResult[]): void;
