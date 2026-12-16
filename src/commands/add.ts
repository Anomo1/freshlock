import { listChanges, summarize } from "../diff.js";
import { parseMaxAge } from "../age.js";
import { examine } from "../examine.js";
import { toFileUrl, type FetchOptions } from "../fetch.js";
import { emptyLockfile, readLockfile, toLockName, writeLockfile, writeSafely } from "../lockfile.js";
import { detectNormalize } from "../normalize.js";
import { print } from "../output.js";
import { clean } from "../text.js";
import { isOwnEdit } from "./update.js";

export interface AddOptions extends FetchOptions {
  source: string;
  maxAge?: string;
  force?: boolean;
}

/** Locks a file to its upstream and brings it up to date. */
export async function add(dir: string, file: string, options: AddOptions): Promise<void> {
  if (options.maxAge) parseMaxAge(options.maxAge);
  const source = toFileUrl(options.source);
  if (!URL.canParse(source) || !/^https?:$/.test(new URL(source).protocol)) {
    throw new Error(`"${clean(options.source)}" is not an http(s) address`);
  }
  const lock = readLockfile(dir) ?? emptyLockfile();
  const name = toLockName(dir, file);
  const normalize = detectNormalize(name);
  const fetchedAt = new Date().toISOString();
  const previous = Object.hasOwn(lock.datasets, name) ? lock.datasets[name] : undefined;
  const entry = { source, integrity: previous?.integrity ?? "", fetchedAt, ...(options.maxAge ? { maxAge: options.maxAge } : {}), normalize };
  const seen = await examine(dir, name, entry, options);
  if (seen.problem) {
    const advice = seen.problem.kind === "suspicious" ? " If that is right, add --force." : "";
    throw new Error(`${name} was not locked: ${seen.problem.text}.${advice}`);
  }
  if (previous && isOwnEdit(seen) && !options.force) {
    throw new Error(`${name} was not changed: it was edited here since it was locked. To take upstream anyway, add --force.`);
  }
  const { content, hash, sameAsHere } = seen.upstream!;
  if (!sameAsHere) writeSafely(seen.path, content);
  lock.datasets[name] = { ...entry, integrity: hash };
  writeLockfile(dir, lock);

  print(`Locked ${clean(name)} to ${clean(source)}${options.maxAge ? `, at most ${options.maxAge} behind` : ""}`);
  if (seen.diff) {
    print(`Your copy was behind: ${summarize(seen.diff)}`);
    for (const { sign, text } of listChanges(seen.diff, 5)) print(`    ${sign} ${text}`);
  }
}
