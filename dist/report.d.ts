import type { CheckResult } from "./commands/check.js";
import { type UpdateResult } from "./commands/update.js";
/** Upstream text as Markdown code, so it cannot add links, mentions or formatting. */
export declare const code: (text: string) => string;
export declare function pullRequestBody(results: UpdateResult[]): string;
export declare function pullRequestTitle(results: UpdateResult[]): string;
export declare function checkSummary(results: CheckResult[]): string;
