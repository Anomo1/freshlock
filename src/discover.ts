import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { toFileUrl } from "./fetch.js";
import { suggestSource } from "./registry.js";

const SKIP_FOLDERS = new Set(["node_modules", "dist", "build", "coverage", "vendor", "target", "venv", "__pycache__"]);
const DATA = /\.(json|geojson|csv|tsv|dat)$/i;
const NOT_DATA =
  /(^|\/)(package(-lock)?|composer|tsconfig[^/]*|jsconfig|lerna|turbo|nx|vercel|deno|biome|manifest|renovate|angular|firebase|app|[^/]*\.config|[^/]*\.schema)\.json$/i;
const MENTIONS = /\.(md|mdx|txt|rst|[cm]?[jt]sx?|py|rb|go|rs|java|kt|php|cs|sh|ps1|ya?ml|toml)$|(^|\/)(Makefile|Dockerfile|package\.json)$/i;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 });

function listFiles(dir: string): string[] {
  try {
    return git(dir, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter(Boolean);
  } catch {
    const walk = (folder: string): string[] =>
      readdirSync(join(dir, folder), { withFileTypes: true }).flatMap((item) => {
        const path = folder ? `${folder}/${item.name}` : item.name;
        if (item.isFile()) return [path];
        return item.isDirectory() && !item.name.startsWith(".") && !SKIP_FOLDERS.has(item.name) ? walk(path) : [];
      });
    return walk("");
  }
}

export function repositoryRoot(dir: string): string {
  try {
    return git(dir, "rev-parse", "--show-toplevel").trim() || dir;
  } catch {
    return dir;
  }
}

/** "owner/name" of this repository on GitHub. Its own files are not their own upstream. */
function ownRepository(dir: string): string | null {
  try {
    const url = git(dir, "remote", "get-url", "origin");
    return /github\.com[/:]([^/]+\/[^/\s]+?)(?:\.git)?\s*$/.exec(url)?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

export interface Candidate {
  file: string;
  /** Places this file may come from, best guess first. */
  sources: { url: string; reason: string }[];
}

/** Finds data files, and links with the same file name elsewhere in the project. */
export function discover(dir: string): Candidate[] {
  const files = listFiles(dir).filter((file) => !file.split("/").some((part) => SKIP_FOLDERS.has(part)));
  const own = ownRepository(dir);
  const links = new Map<string, { url: string; reason: string }[]>();
  for (const file of files.filter((name) => MENTIONS.test(name))) {
    let text;
    try {
      if (statSync(join(dir, file)).size > 500_000) continue;
      text = readFileSync(join(dir, file), "utf8");
    } catch {
      continue; // deleted but still in the index
    }
    for (const [match] of text.matchAll(/https?:\/\/[^\s"'`<>()[\]{}\\]+/g)) {
      const url = toFileUrl(match.replace(/[.,;:!?]+$/, ""));
      if (own && url.toLowerCase().includes(`/${own}/`)) continue;
      const name = /\/([^/?#]+?)(?:\.gz)?(?:[?#].*)?$/.exec(url)?.[1]?.toLowerCase();
      if (!name) continue;
      const found = links.get(name) ?? [];
      if (!found.some((link) => link.url === url)) links.set(name, [...found, { url, reason: `linked in ${file}` }]);
    }
  }
  return files
    .map((file) => {
      const known = suggestSource(file);
      const sources = [...(links.get(file.slice(file.lastIndexOf("/") + 1).toLowerCase()) ?? [])];
      if (known && !sources.some(({ url }) => url === known.source)) {
        sources.push({ url: known.source, reason: known.note });
      }
      return { file, sources };
    })
    .filter(({ file, sources }) => !NOT_DATA.test(file) && (DATA.test(file) || suggestSource(file)) && !(sources.length === 0 && file.startsWith(".")));
}
