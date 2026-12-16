// Entry point of the GitHub Action (see action.yml).
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { relative, resolve } from "node:path";
import { countFailures, printCheck, runCheck } from "./commands/check.js";
import { changedFile, needsAttention, printUpdate, runUpdate, type UpdateResult } from "./commands/update.js";
import { LOCKFILE_NAME } from "./lockfile.js";
import { checkSummary, pullRequestBody, pullRequestTitle } from "./report.js";

const env = (name: string) => process.env[name] ?? "";
const input = (name: string) => env(`INPUT_${name.toUpperCase()}`).trim();
const append = (variable: string, text: string) => {
  if (env(variable)) appendFileSync(env(variable), `${text}\n`);
};
const output = (name: string, value: string) => append("GITHUB_OUTPUT", `${name}=${value.replace(/[\r\n]/g, " ")}`);
const escapeData = (text: string) => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
const escapeProperty = (text: string) => escapeData(text).replace(/:/g, "%3A").replace(/,/g, "%2C");
const annotate = (level: "error" | "warning", file: string, text: string) =>
  console.log(`::${level} file=${escapeProperty(file)}::${escapeData(text)}`);

/** Prints text that may contain words from a download, with workflow commands switched off. */
function printPlain(show: () => void): void {
  const token = randomUUID();
  console.log(`::stop-commands::${token}`);
  try {
    show();
  } finally {
    console.log(`::${token}::`);
  }
}

const dir = resolve(env("GITHUB_WORKSPACE") || ".", input("working-directory") || ".");
const inRepository = (file: string) => relative(env("GITHUB_WORKSPACE") || ".", resolve(dir, file)).replaceAll("\\", "/");

async function check(): Promise<boolean> {
  const results = await runCheck(dir, { strict: input("strict") === "true" });
  printPlain(() => printCheck(results));
  for (const { file, status, failed, detail } of results) {
    if (status !== "fresh") annotate(failed ? "error" : "warning", inRepository(file), `${status}: ${detail}`);
  }
  append("GITHUB_STEP_SUMMARY", checkSummary(results));
  return countFailures(results) === 0;
}

const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
const gitSucceeds = (...args: string[]) => {
  try {
    execFileSync("git", args, { cwd: dir, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

async function github(method: string, path: string, body?: unknown) {
  const response = await fetch(`${env("GITHUB_API_URL") || "https://api.github.com"}/repos/${env("GITHUB_REPOSITORY")}${path}`, {
    method,
    headers: { authorization: `Bearer ${input("token")}`, accept: "application/vnd.github+json", "user-agent": "freshlock" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const answer = await response.json().catch(() => ({}));
  if (response.ok) return answer;
  const message = (answer as { message?: string }).message ?? response.statusText;
  const hint = /not permitted to create/i.test(message)
    ? " Allow it under Settings, Actions, General: “Allow GitHub Actions to create and approve pull requests”."
    : response.status === 403 ? " The job needs the permissions contents: write and pull-requests: write." : "";
  throw new Error(`GitHub answered ${response.status}: ${message}.${hint}`);
}

/** Makes the open pull request say exactly what is true today: opens, updates, closes it, or leaves it. */
async function syncPullRequest(results: UpdateResult[]): Promise<void> {
  const base = input("base") || env("GITHUB_REF_NAME");
  const branch = input("branch") || "freshlock/update";
  if (branch === base) throw new Error(`The branch for updates cannot be "${base}" itself.`);
  const owner = env("GITHUB_REPOSITORY").split("/")[0];
  const query = `state=open&base=${encodeURIComponent(base)}&head=${encodeURIComponent(`${owner}:${branch}`)}`;
  const [open] = (await github("GET", `/pulls?${query}`)) as { number: number; html_url: string }[];

  if (!results.some((result) => changedFile(result) || result.renew)) {
    // A source that did not answer says nothing about the change in the pull request.
    if (open && !results.some(({ outcome }) => outcome === "failed" || outcome === "refused")) {
      await github("PATCH", `/pulls/${open.number}`, { state: "closed" });
      console.log(`Closed ${open.html_url}: the files match their sources again.`);
    }
    return;
  }
  const files = results.filter(changedFile).map(({ file }) => file);
  const same = open && gitSucceeds("fetch", "--depth=1", "origin", `refs/heads/${branch}`)
    && gitSucceeds("diff", "--quiet", "FETCH_HEAD", "--", ...results.map(({ file }) => file));
  if (same) {
    console.log(`The open pull request already has these changes: ${open.html_url}`);
    output("pull-request-url", open.html_url);
    return;
  }

  const title = pullRequestTitle(results);
  git("checkout", "-B", branch);
  git("add", "--force", "--", LOCKFILE_NAME, ...files);
  git("-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
    "commit", "--no-verify", "-m", title);
  git("push", "--force", "origin", `HEAD:refs/heads/${branch}`);

  const content = { title, body: pullRequestBody(results) };
  const pull = (open
    ? await github("PATCH", `/pulls/${open.number}`, content)
    : await github("POST", "/pulls", { ...content, head: branch, base })) as { html_url: string };
  console.log(`${open ? "Updated" : "Opened"} ${pull.html_url}`);
  output("pull-request-url", pull.html_url);
}

/** A source that is down for a day is not news. One that is gone, refused, or edited here is. */
const isNews = ({ outcome, gone }: Pick<UpdateResult, "outcome" | "gone">) =>
  outcome === "refused" || outcome === "protected" || gone === true;

async function update(asPullRequest: boolean): Promise<boolean> {
  const results = await runUpdate(dir);
  printPlain(() => printUpdate(results));
  const changed = results.some(changedFile);
  output("changed", String(changed));
  if (changed) append("GITHUB_STEP_SUMMARY", pullRequestBody(results));
  for (const { file, outcome, detail, gone } of results.filter(needsAttention)) {
    annotate(isNews({ outcome, gone }) ? "error" : "warning", inRepository(file), `${outcome}: ${detail}`);
  }
  if (asPullRequest) await syncPullRequest(results);
  return !results.some(isNews);
}

async function main(): Promise<boolean> {
  const mode = input("mode") || "check";
  if (mode === "check") return check();
  if (mode === "update") return update(false);
  if (mode === "pull-request") return update(true);
  throw new Error(`Unknown mode "${mode}". Use check, update or pull-request.`);
}

main().then(
  (ok) => {
    process.exitCode = ok ? 0 : 1;
  },
  (error: Error) => {
    console.log(`::error::${escapeData(error.message)}`);
    process.exitCode = 1;
  },
);
