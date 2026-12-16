import { listChanges, summarize } from "../diff.js";
import { isPastHalf } from "../age.js";
import { examine } from "../examine.js";
import { inParallel } from "../fetch.js";
import { LOCKFILE_NAME, toLockName, writeLockfile, writeSafely } from "../lockfile.js";
import { needLockfile, paint, print } from "../output.js";
import { clean, command } from "../text.js";
export const needsAttention = ({ outcome }) => ["refused", "protected", "failed"].includes(outcome);
export const changedFile = ({ outcome }) => outcome === "updated" || outcome === "restored";
/** Somebody changed the file here, and not to what upstream has. */
export const isOwnEdit = ({ here, upstream }) => (here === "edited" || here === "broken") && !upstream?.sameAsHere;
export async function runUpdate(dir, options = {}) {
    const lock = needLockfile(dir);
    const files = options.files?.length
        ? [...new Set(options.files.map((file) => toLockName(dir, file)))]
        : Object.keys(lock.datasets);
    const unknown = files.filter((file) => !Object.hasOwn(lock.datasets, file));
    if (unknown.length)
        throw new Error(`Not in ${LOCKFILE_NAME}: ${unknown.map((file) => clean(file)).join(", ")}`);
    const now = new Date();
    const results = await inParallel(files, async (file) => {
        const entry = lock.datasets[file];
        const base = { file, source: entry.source };
        const seen = await examine(dir, file, entry, options);
        if (seen.problem) {
            const outcome = seen.problem.kind === "suspicious" ? "refused" : "failed";
            return { ...base, outcome, detail: seen.problem.text, gone: seen.problem.kind === "gone" };
        }
        const { content, hash, sameAsHere } = seen.upstream;
        if (isOwnEdit(seen) && !options.force)
            return { ...base, outcome: "protected", detail: "this file was edited here" };
        const outcome = sameAsHere ? "unchanged" : seen.here === "missing" && hash === entry.integrity ? "restored" : "updated";
        const renew = hash !== entry.integrity || isPastHalf(entry.fetchedAt, entry.maxAge, now);
        if (!options.dryRun) {
            try {
                if (!sameAsHere)
                    writeSafely(seen.path, content);
            }
            catch (error) {
                return { ...base, outcome: "failed", detail: `could not write the file (${clean(error.message)})` };
            }
            entry.integrity = hash;
            entry.fetchedAt = now.toISOString();
        }
        return { ...base, outcome, diff: seen.diff, renew };
    });
    if (!options.dryRun && results.some((result) => !needsAttention(result)))
        writeLockfile(dir, lock);
    return results;
}
export function printUpdate(results, dryRun = false) {
    for (const { file: name, outcome, detail, diff } of results) {
        const file = clean(name);
        if (outcome === "unchanged")
            print(`${paint("green", "✓")} ${file}  ${paint("dim", "matches upstream")}`);
        else if (outcome === "restored")
            print(`${paint("cyan", "↑")} ${file}  restored`);
        else if (outcome === "updated") {
            print(`${paint("cyan", "↑")} ${file}  ${diff ? summarize(diff) : "new file"}`);
            if (diff)
                for (const { sign, text } of listChanges(diff, 4))
                    print(`    ${sign} ${text}`);
        }
        else {
            const advice = outcome === "failed" ? "The file here was left alone."
                : `The file here was left alone. To take upstream anyway: ${command("update", "--force", name) ?? "freshlock update --force, with this file name"}`;
            print(`${paint("red", "✗")} ${file}  ${outcome}: ${detail}\n    ${advice}`);
        }
    }
    if (dryRun)
        print("\nNothing was written (--dry-run).");
}
