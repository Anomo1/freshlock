import { listChanges, summarize } from "./diff.js";
import { clean } from "./text.js";
import type { CheckResult } from "./commands/check.js";
import { changedFile, needsAttention, type UpdateResult } from "./commands/update.js";

/** Upstream text as Markdown code, so it cannot add links, mentions or formatting. */
export const code = (text: string) => `\`${text.replaceAll("`", "'").replace(/[\r\n]+/g, " ")}\``;

const block = (text: string) => `\`\`\`diff\n${text.replaceAll("```", "~~~")}\n\`\`\``;

export function pullRequestBody(results: UpdateResult[]): string {
  const changed = results.filter(changedFile);
  const open = results.filter(needsAttention);
  const parts = [changed.length
    ? "These data files changed at their source. Every download was checked before it was accepted."
    : "The data files still match their sources. This renews the dates in `data.lock`, so that `max-age` does not run out."];
  for (const { file, source, outcome, diff } of changed) {
    parts.push(`### ${code(file)}`);
    parts.push(`${outcome === "restored" ? "Restored" : diff ? summarize(diff) : "New file"}, from ${code(source)}`);
    const lines = diff ? listChanges(diff, 20).map(({ sign, text }) => `${sign === "~" ? "!" : sign} ${text}`) : [];
    if (lines.length) parts.push(block(lines.join("\n")));
  }
  if (open.length) {
    parts.push("### Left alone");
    parts.push(open.map(({ file, outcome, detail }) => `- ${code(file)} ${outcome}: ${code(detail ?? "")}`).join("\n"));
  }
  parts.push("Close this pull request to skip these changes for now. Made by [freshlock](https://github.com/Anomo1/freshlock).");
  return parts.join("\n\n").slice(0, 60_000); // GitHub allows 65,536 characters
}

export function pullRequestTitle(results: UpdateResult[]): string {
  const files = results.filter(changedFile).map(({ file }) => file.slice(file.lastIndexOf("/") + 1));
  if (files.length === 0) return "Confirm data files";
  return files.length === 1 ? `Update ${clean(files[0])}` : `Update ${files.length} data files`;
}

export function checkSummary(results: CheckResult[]): string {
  const rows = results.map(({ file, status, failed, detail }) => {
    const sign = failed ? "❌" : status === "fresh" ? "✅" : "⚠️";
    return `| ${sign} ${status} | ${code(file).replaceAll("|", "\\|")} | ${detail ? code(detail).replaceAll("|", "\\|") : ""} |`;
  });
  return ["### Freshlock", "", "| | File | |", "| :-- | :-- | :-- |", ...rows, ""].join("\n");
}
