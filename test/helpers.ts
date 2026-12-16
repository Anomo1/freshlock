import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterAll, beforeAll, beforeEach } from "vitest";
import type { Lockfile } from "../src/lockfile.js";

export type Answer = string | Buffer | number | ((request: IncomingMessage, response: ServerResponse, body: string) => void);

/** A source whose answers the test decides. */
export function useServer() {
  const answers: Record<string, Answer> = {};
  const hits: string[] = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const path = request.url!.slice(1).split("?")[0]!;
    hits.push(`${request.method} ${path}`);
    const answer = answers[path] ?? 404;
    if (typeof answer === "function") return answer(request, response, body);
    if (typeof answer === "number") response.statusCode = answer;
    response.end(typeof answer === "number" ? "" : answer);
  });
  beforeAll(() => new Promise<void>((done) => server.listen(0, "127.0.0.1", done)));
  beforeEach(() => void hits.splice(0));
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });
  return { answers, hits, url: (path: string) => `http://127.0.0.1:${(server.address() as AddressInfo).port}/${path}` };
}

const folders: string[] = [];
export function cleanUp() {
  afterAll(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true, maxRetries: 5 })));
}

export function project(files: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "freshlock-"));
  folders.push(dir);
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  };
  for (const [file, text] of Object.entries(files)) write(file, text);
  return {
    dir,
    write,
    read: (file: string) => readFileSync(join(dir, file), "utf8"),
    lock: () => JSON.parse(readFileSync(join(dir, "data.lock"), "utf8")) as Lockfile,
    editLock(edit: (lock: Lockfile) => void) {
      const lock = this.lock();
      edit(lock);
      write("data.lock", JSON.stringify(lock));
    },
  };
}

export function run(script: string, cwd: string, args: string[] = [], env: Record<string, string> = {}) {
  return new Promise<{ code: number | null; out: string }>((done) => {
    const child = spawn(process.execPath, [resolve("dist", script), ...args], { cwd, env: { ...process.env, ...env } });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("close", (code) => done({ code, out }));
  });
}

export const rows = (count: number) => JSON.stringify(Array.from({ length: count }, (_, id) => ({ id, name: `n${id}` })));
export const LONG_AGO = "2020-01-01T00:00:00.000Z";
