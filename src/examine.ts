import { existsSync, readFileSync } from "node:fs";
import { diffContent, type Diff } from "./diff.js";
import { fetchSource, GoneError, type FetchOptions } from "./fetch.js";
import { findProblem } from "./guard.js";
import { resolveInside, type DatasetEntry, type NormalizeMode } from "./lockfile.js";
import { detectNormalize, fingerprints } from "./normalize.js";
import { clean } from "./text.js";

export interface Examined {
  mode: NormalizeMode;
  /** Absolute path of the file. */
  path: string;
  /** The file here compared with data.lock. "broken": it cannot be read as its type. */
  here: "intact" | "edited" | "broken" | "missing";
  /** A download that passed the checks. */
  upstream?: { content: Buffer; hash: string; sameAsHere: boolean };
  /** Why there is no usable upstream. "gone": waiting will not help. */
  problem?: { kind: "unreachable" | "gone" | "suspicious"; text: string };
  /** What would change here by taking upstream. */
  diff?: Diff;
}

export interface ExamineOptions extends FetchOptions {
  offline?: boolean;
  /** Accept a download that looks wrong. */
  force?: boolean;
}

/** Looks at one locked file and its upstream. Changes nothing. */
export async function examine(dir: string, file: string, entry: DatasetEntry, options: ExamineOptions): Promise<Examined> {
  const mode = entry.normalize ?? detectNormalize(file);
  const path = resolveInside(dir, file);
  const local = existsSync(path) ? readFileSync(path) : null;
  let known: string[] = [];
  let here: Examined["here"] = local ? "edited" : "missing";
  if (local) {
    try {
      known = fingerprints(local, mode);
      if (known.includes(entry.integrity)) here = "intact";
    } catch {
      here = "broken";
    }
  }
  const result: Examined = { mode, path, here };
  if (options.offline) return result;

  const refuse = (kind: "unreachable" | "gone" | "suspicious", error: unknown): Examined => ({
    ...result, problem: { kind, text: clean(error instanceof Error ? error.message : error, 200) },
  });
  let content: Buffer;
  try {
    content = await fetchSource(entry.source, file, options);
  } catch (error) {
    return refuse(error instanceof GoneError ? "gone" : "unreachable", error);
  }
  try {
    const suspicious = options.force ? null : findProblem(file, mode, content, local);
    if (suspicious) return refuse("suspicious", suspicious);
    const hash = fingerprints(content, mode)[0]!;
    const sameAsHere = known.includes(hash);
    return {
      ...result,
      upstream: { content, hash, sameAsHere },
      diff: local && !sameAsHere ? diffContent(local, content, mode) : undefined,
    };
  } catch (error) {
    return refuse("suspicious", error);
  }
}
