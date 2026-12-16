export { runCheck } from "./commands/check.js";
export { runUpdate } from "./commands/update.js";
export { add } from "./commands/add.js";
export { diffContent, summarize, listChanges } from "./diff.js";
export { findProblem } from "./guard.js";
export { hashContent, fingerprints, detectNormalize } from "./normalize.js";
export { evaluateStatus, isFailure } from "./status.js";
export { readLockfile, writeLockfile, LOCKFILE_NAME } from "./lockfile.js";
