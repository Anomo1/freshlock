import { isPast } from "./age.js";
/**
 * Agreement counts, not age: a file that still matches upstream is fresh however old it is.
 * The age only decides how long a difference, or an upstream that does not answer, is tolerated.
 */
export function evaluateStatus({ here, upstream, fetchedAt, maxAge, now }) {
    if (here === "missing")
        return "missing";
    if (here !== "intact")
        return "modified";
    if (upstream === "same")
        return "fresh";
    if (isPast(fetchedAt, maxAge, now))
        return "stale";
    return { different: "drift", unknown: "unverified", skipped: "fresh" }[upstream];
}
/** Statuses that make `freshlock check` fail. Strict also fails on a difference that is still allowed. */
export function isFailure(status, strict) {
    if (status === "fresh")
        return false;
    return strict || (status !== "drift" && status !== "unverified");
}
