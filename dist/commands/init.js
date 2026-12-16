import { existsSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";
import { overlap } from "../diff.js";
import { discover, repositoryRoot } from "../discover.js";
import { examine } from "../examine.js";
import { inParallel } from "../fetch.js";
import { emptyLockfile, LOCKFILE_NAME, readLockfile, writeLockfile, writeSafely } from "../lockfile.js";
import { detectNormalize } from "../normalize.js";
import { paint, print } from "../output.js";
import { clean, command } from "../text.js";
export const WORKFLOW_PATH = ".github/workflows/freshlock.yml";
const workflowFor = (folder) => {
    const where = folder ? `working-directory: ${JSON.stringify(folder)}` : "";
    return `name: Freshlock
on:
  push:
    branches: [main, master]
  pull_request:
  schedule:
    - cron: "17 6 * * 1" # Monday morning
  workflow_dispatch:

jobs:
  # Fails when a data file was edited, is missing, or is too far behind its source.
  check:
    if: github.event_name == 'push' || github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v4
      - uses: Anomo1/freshlock@v0${where && `\n        with:\n          ${where}`}

  # Opens a pull request when a source has changed.
  update:
    if: github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
      - uses: Anomo1/freshlock@v0
        with:
          mode: pull-request${where && `\n          ${where}`}
`;
};
/** Below this, two files with the same name are probably different data. */
const RELATED = 0.5;
async function findUpstream(dir, { file, sources }, options) {
    const entry = { integrity: "", fetchedAt: new Date().toISOString(), normalize: detectNormalize(file) };
    const matches = [];
    for (const { url, reason } of sources.slice(0, 4)) {
        const seen = await examine(dir, file, { ...entry, source: url }, { ...options, force: false });
        if (!seen.upstream)
            continue;
        matches.push({ url, reason, hash: seen.upstream.hash, share: seen.diff ? overlap(seen.diff) : 1, identical: seen.upstream.sameAsHere });
        if (seen.upstream.sameAsHere)
            break;
    }
    const [best] = matches.sort((a, b) => Number(b.identical) - Number(a.identical) || b.share - a.share);
    return { file, best: best && best.share >= RELATED ? best : undefined };
}
export async function init(dir, options = {}) {
    const before = readLockfile(dir);
    const lock = before ?? emptyLockfile();
    const candidates = discover(dir).filter(({ file }) => !Object.hasOwn(lock.datasets, file));
    const traceable = options.offline ? [] : candidates.filter(({ sources }) => sources.length > 0);
    if (traceable.length)
        print(`Comparing ${traceable.length} data ${traceable.length === 1 ? "file" : "files"} with possible sources…\n`);
    const found = await inParallel(traceable, (candidate) => findUpstream(dir, candidate, options));
    for (const { file, best } of found) {
        if (!best)
            continue;
        if (best.identical) {
            lock.datasets[file] = {
                source: best.url, integrity: best.hash, fetchedAt: new Date().toISOString(), normalize: detectNormalize(file),
            };
            print(`${paint("green", "✓")} ${clean(file)}  locked: identical to ${clean(best.url)} (${clean(best.reason)})`);
        }
        else {
            const share = Math.min(99, Math.floor(best.share * 100));
            const add = command("add", file, best.url);
            print(`${paint("yellow", "!")} ${clean(file)}  behind: ${share}% of it is in ${clean(best.reason)}. To update and lock it${add ? ":" : ", use freshlock add with"}`);
            print(`    ${add ?? clean(best.url)}`);
        }
    }
    writeLockfile(dir, lock);
    const unknown = candidates.filter(({ file }) => !found.some((item) => item.file === file && item.best));
    if (unknown.length) {
        print(`${found.some(({ best }) => best) ? "\n" : ""}No source found for ${unknown.length} data ${unknown.length === 1 ? "file" : "files"}. If one was copied from somewhere:`);
        print("    freshlock add <file> <url>");
        for (const { file } of unknown.slice(0, 10))
            print(`  ${paint("dim", "·")} ${clean(file)}`);
        if (unknown.length > 10)
            print(`  and ${unknown.length - 10} more`);
    }
    if (!before)
        print(`\nCreated ${LOCKFILE_NAME}. Commit it.`);
    // GitHub only reads workflows in the top folder of the repository.
    const top = repositoryRoot(dir);
    const workflow = join(top, WORKFLOW_PATH);
    if (existsSync(workflow)) {
        if (options.github)
            print(`${WORKFLOW_PATH} already exists, so it was left alone.`);
    }
    else if (options.github) {
        const folder = relative(realpathSync.native(top), realpathSync.native(dir)).replaceAll("\\", "/");
        writeSafely(workflow, workflowFor(folder));
        print(`Created ${folder ? `${WORKFLOW_PATH} in the top folder of the repository` : WORKFLOW_PATH}. Commit it too.`);
        print("Then allow it once: Settings, Actions, General, “Allow GitHub Actions to create and approve pull requests”.");
    }
    else {
        print("To get a pull request when a source changes: freshlock init --github");
    }
}
