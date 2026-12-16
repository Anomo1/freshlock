import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { parseMaxAge } from "./age.js";
import { clean } from "./text.js";

export type NormalizeMode = "json" | "csv" | "bytes";

export interface DatasetEntry {
  /** Upstream URL the file was copied from. */
  source: string;
  /** Hash of the normalized content, e.g. "sha256-abc123…". */
  integrity: string;
  /** When the file was last known to match upstream. */
  fetchedAt: string;
  /** How far behind upstream the file may get, e.g. "30d". Absent: no limit. */
  maxAge?: string;
  /** How content is normalized before hashing. Default: from the file extension. */
  normalize?: NormalizeMode;
}

export interface Lockfile {
  version: 1;
  datasets: Record<string, DatasetEntry>;
}

export const LOCKFILE_NAME = "data.lock";
const MODES = ["json", "csv", "bytes"];

export const emptyLockfile = (): Lockfile => ({ version: 1, datasets: {} });

function checkEntry(file: string, entry: DatasetEntry): void {
  const fail = (what: string): never => {
    throw new Error(`${LOCKFILE_NAME}: "${clean(file)}" ${what}`);
  };
  if (entry === null || typeof entry !== "object") fail("is not an object");
  if (typeof entry.source !== "string" || !/^https?:\/\//.test(entry.source)) fail("needs an http(s) source");
  if (typeof entry.integrity !== "string") fail("has no integrity hash");
  if (Number.isNaN(Date.parse(entry.fetchedAt))) fail("has no valid fetchedAt date");
  if (entry.normalize !== undefined && !MODES.includes(entry.normalize)) {
    fail(`has an unknown normalize mode (use ${MODES.join(", ")})`);
  }
  if (entry.maxAge !== undefined) {
    try {
      parseMaxAge(entry.maxAge);
    } catch (error) {
      fail(`has an ${(error as Error).message}`);
    }
  }
}

export function readLockfile(dir: string): Lockfile | null {
  const path = join(dir, LOCKFILE_NAME);
  if (!existsSync(path)) return null;
  let lock: Lockfile;
  try {
    lock = JSON.parse(readFileSync(path, "utf8")) as Lockfile;
  } catch (error) {
    throw new Error(`${LOCKFILE_NAME} is not valid JSON: ${(error as Error).message}`);
  }
  if (lock?.version !== 1 || lock.datasets === null || typeof lock.datasets !== "object") {
    throw new Error(`${LOCKFILE_NAME}: unsupported format`);
  }
  for (const [file, entry] of Object.entries(lock.datasets)) {
    checkEntry(file, entry);
    resolveInside(dir, file);
  }
  return lock;
}

export function writeLockfile(dir: string, lock: Lockfile): void {
  const datasets = Object.fromEntries(
    Object.entries(lock.datasets).sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  writeSafely(join(dir, LOCKFILE_NAME), JSON.stringify({ version: lock.version, datasets }, null, 2) + "\n");
}

/** The name a file has in data.lock: relative, with forward slashes. */
export function toLockName(dir: string, file: string): string {
  return relative(resolve(dir), resolveInside(dir, file)).replaceAll("\\", "/");
}

/** Git's own folder under any name a file system accepts for it: ".GIT", ".git. ", "GIT~1", ".git::$DATA". */
const isGitFolder = (segment: string) => /^(\.git|git~\d+)[\s.]*(:.*)?$/i.test(segment);

/**
 * Absolute path of a locked file. data.lock can come from a stranger's pull request, so this
 * follows every link first and refuses paths that end up outside the project or inside .git.
 */
export function resolveInside(dir: string, file: string): string {
  const root = resolve(dir);
  const path = resolve(root, file);
  let existing = path;
  while (!existsSync(existing)) existing = dirname(existing);
  const realPath = join(realpathSync.native(existing), relative(existing, path));

  const refused = [relative(root, path), relative(realpathSync.native(root), realPath)].some((way) => {
    const segments = way.split(/[/\\]/);
    return way === "" || isAbsolute(way) || segments[0] === ".." || segments.some(isGitFolder);
  });
  if (refused) throw new Error(`"${clean(file)}" is outside the project, so freshlock will not touch it`);
  if (relative(root, path) === LOCKFILE_NAME) throw new Error(`${LOCKFILE_NAME} cannot lock itself`);
  return path;
}

/** Writes next to the target and renames, so a crash never leaves half a file. */
export function writeSafely(path: string, content: Buffer | string): void {
  mkdirSync(dirname(path), { recursive: true });
  const target = existsSync(path) ? realpathSync.native(path) : path;
  const temporary = join(dirname(target), `.freshlock-${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, content, { flag: "wx" });
    renameSync(temporary, target);
  } finally {
    rmSync(temporary, { force: true });
  }
}
