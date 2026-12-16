import { ageInDays } from "../age.js";
import { listChanges, summarize, type Diff } from "../diff.js";
import { examine } from "../examine.js";
import { inParallel, type FetchOptions } from "../fetch.js";
import { needLockfile, paint, print } from "../output.js";
import { clean, command } from "../text.js";
import { evaluateStatus, isFailure, type DatasetStatus } from "../status.js";

export interface CheckOptions extends FetchOptions {
  strict?: boolean;
  /** Do not ask upstream: only check the files here and their age. */
  offline?: boolean;
}

export interface CheckResult {
  file: string;
  status: DatasetStatus;
  failed: boolean;
  ageDays: number;
  maxAge?: string;
  detail?: string;
  diff?: Diff;
}

export async function runCheck(dir: string, options: CheckOptions = {}): Promise<CheckResult[]> {
  const lock = needLockfile(dir);
  const now = new Date();
  return inParallel(Object.entries(lock.datasets), async ([file, entry]) => {
    const seen = await examine(dir, file, entry, options);
    const status = evaluateStatus({
      here: seen.here,
      upstream: options.offline ? "skipped" : !seen.upstream ? "unknown" : seen.upstream.sameAsHere ? "same" : "different",
      fetchedAt: entry.fetchedAt,
      maxAge: entry.maxAge,
      now,
    });
    const changed = seen.diff ? `Upstream changed: ${summarize(seen.diff)}. ` : "";
    const problem = seen.problem ? `Not compared: ${seen.problem.text}. ` : "";
    const force = command("update", "--force", file) ?? "freshlock update --force, with this file name";
    const detail = {
      fresh: undefined,
      drift: `${changed}Run freshlock update.`,
      stale: `${changed}${problem}Last confirmed more than ${entry.maxAge} ago. Run freshlock update.`,
      modified: seen.here === "broken" ? `This is no longer valid ${seen.mode.toUpperCase()}. To go back to upstream: ${force}`
        : seen.upstream?.sameAsHere ? "It matches upstream, but data.lock does not know that yet. Run freshlock update."
        : `Edited here since it was locked. To go back to upstream: ${force}`,
      missing: "The file is gone. Run freshlock update to restore it.",
      unverified: problem.trim(),
    }[status];
    return {
      file,
      status,
      failed: isFailure(status, options.strict ?? false),
      ageDays: ageInDays(entry.fetchedAt, now),
      maxAge: entry.maxAge,
      detail,
      diff: status === "drift" || status === "stale" ? seen.diff : undefined,
    };
  });
}

export const countFailures = (results: CheckResult[]) => results.filter(({ failed }) => failed).length;

export function printCheck(results: CheckResult[]): void {
  const width = Math.max(0, ...results.map(({ file }) => file.length));
  for (const { file, status, failed, detail, diff, ageDays } of results) {
    const [sign, color] = failed ? (["✗", "red"] as const) : status === "fresh" ? (["✓", "green"] as const) : (["!", "yellow"] as const);
    const age = ageDays === 0 ? "today" : ageDays === 1 ? "1 day ago" : `${ageDays} days ago`;
    print(`${paint(color, `${sign} ${status.padEnd(10)}`)} ${clean(file).padEnd(width)}  ${paint("dim", `updated ${age}`)}`);
    if (detail) print(`  ${detail}`);
    if (diff) for (const { sign: mark, text } of listChanges(diff, 3)) print(`    ${mark} ${text}`);
  }
  const failed = countFailures(results);
  const open = results.filter((result) => !result.failed && result.status !== "fresh").length;
  const total = `${results.length} ${results.length === 1 ? "file" : "files"}`;
  print(results.length === 0 ? "data.lock is empty. Add a file: freshlock add <file> <url>"
    : `\n${total} checked: ${results.length - failed - open} fresh, ${open} to look at, ${failed} failed`);
}
