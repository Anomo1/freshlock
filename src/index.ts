export { runCheck, type CheckOptions, type CheckResult } from "./commands/check.js";
export { runUpdate, type UpdateOptions, type UpdateOutcome, type UpdateResult } from "./commands/update.js";
export { add, type AddOptions } from "./commands/add.js";
export { diffContent, summarize, listChanges, type Diff } from "./diff.js";
export { findProblem } from "./guard.js";
export { hashContent, fingerprints, detectNormalize } from "./normalize.js";
export { evaluateStatus, isFailure, type DatasetStatus, type StatusInput } from "./status.js";
export { readLockfile, writeLockfile, LOCKFILE_NAME, type Lockfile, type DatasetEntry, type NormalizeMode } from "./lockfile.js";
