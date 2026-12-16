import { existsSync, readFileSync } from "node:fs";
import { diffContent } from "./diff.js";
import { fetchSource, GoneError } from "./fetch.js";
import { findProblem } from "./guard.js";
import { resolveInside } from "./lockfile.js";
import { detectNormalize, fingerprints } from "./normalize.js";
import { clean } from "./text.js";
/** Looks at one locked file and its upstream. Changes nothing. */
export async function examine(dir, file, entry, options) {
    const mode = entry.normalize ?? detectNormalize(file);
    const path = resolveInside(dir, file);
    const local = existsSync(path) ? readFileSync(path) : null;
    let known = [];
    let here = local ? "edited" : "missing";
    if (local) {
        try {
            known = fingerprints(local, mode);
            if (known.includes(entry.integrity))
                here = "intact";
        }
        catch {
            here = "broken";
        }
    }
    const result = { mode, path, here };
    if (options.offline)
        return result;
    const refuse = (kind, error) => ({
        ...result, problem: { kind, text: clean(error instanceof Error ? error.message : error, 200) },
    });
    let content;
    try {
        content = await fetchSource(entry.source, file, options);
    }
    catch (error) {
        return refuse(error instanceof GoneError ? "gone" : "unreachable", error);
    }
    try {
        const suspicious = options.force ? null : findProblem(file, mode, content, local);
        if (suspicious)
            return refuse("suspicious", suspicious);
        const hash = fingerprints(content, mode)[0];
        const sameAsHere = known.includes(hash);
        return {
            ...result,
            upstream: { content, hash, sameAsHere },
            diff: local && !sameAsHere ? diffContent(local, content, mode) : undefined,
        };
    }
    catch (error) {
        return refuse("suspicious", error);
    }
}
