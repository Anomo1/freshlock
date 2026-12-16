import { type FetchOptions } from "../fetch.js";
export declare const WORKFLOW_PATH = ".github/workflows/freshlock.yml";
export interface InitOptions extends FetchOptions {
    offline?: boolean;
    github?: boolean;
}
export declare function init(dir: string, options?: InitOptions): Promise<void>;
