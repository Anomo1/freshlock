export type DatasetStatus = "fresh" | "drift" | "stale" | "modified" | "missing" | "unverified";
export interface StatusInput {
    /** The file here compared with data.lock. */
    here: "intact" | "edited" | "broken" | "missing";
    /** Upstream compared with the file here. "unknown": no usable answer. "skipped": not asked. */
    upstream: "same" | "different" | "unknown" | "skipped";
    fetchedAt: string;
    maxAge?: string;
    now: Date;
}
/**
 * Agreement counts, not age: a file that still matches upstream is fresh however old it is.
 * The age only decides how long a difference, or an upstream that does not answer, is tolerated.
 */
export declare function evaluateStatus({ here, upstream, fetchedAt, maxAge, now }: StatusInput): DatasetStatus;
/** Statuses that make `freshlock check` fail. Strict also fails on a difference that is still allowed. */
export declare function isFailure(status: DatasetStatus, strict: boolean): boolean;
