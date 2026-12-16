import { isPast } from "./age.js";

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
export function evaluateStatus({ here, upstream, fetchedAt, maxAge, now }: StatusInput): DatasetStatus {
  if (here === "missing") return "missing";
  if (here !== "intact") return "modified";
  if (upstream === "same") return "fresh";
  if (isPast(fetchedAt, maxAge, now)) return "stale";
  return { different: "drift", unknown: "unverified", skipped: "fresh" }[upstream] as DatasetStatus;
}

/** Statuses that make `freshlock check` fail. Strict also fails on a difference that is still allowed. */
export function isFailure(status: DatasetStatus, strict: boolean): boolean {
  if (status === "fresh") return false;
  return strict || (status !== "drift" && status !== "unverified");
}
