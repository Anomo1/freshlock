export interface FetchOptions {
    /** How long upstream may stay silent. */
    timeoutMs?: number;
    retryDelayMs?: number;
}
/** Links people copy from the GitHub website show a page. This gives the file behind it. */
export declare function toFileUrl(url: string): string;
/** An error that trying again later will not fix, such as 404. */
export declare class GoneError extends Error {
}
/** Downloads a source. Tries again after a server or network error, gives up on a server that hangs. */
export declare function fetchSource(url: string, file?: string, options?: FetchOptions): Promise<Buffer>;
/** Runs the jobs with a few at a time and keeps their order. */
export declare function inParallel<T, R>(items: T[], job: (item: T) => Promise<R>, width?: number): Promise<R[]>;
