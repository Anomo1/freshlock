import { type FetchOptions } from "../fetch.js";
export interface AddOptions extends FetchOptions {
    source: string;
    maxAge?: string;
    force?: boolean;
}
/** Locks a file to its upstream and brings it up to date. */
export declare function add(dir: string, file: string, options: AddOptions): Promise<void>;
