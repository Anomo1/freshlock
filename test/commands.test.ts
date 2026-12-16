import { existsSync, mkdirSync, readdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { runCheck, runUpdate } from "../src/index.js";
import { cleanUp, LONG_AGO, project, rows, run, useServer } from "./helpers.js";

cleanUp();
const server = useServer();
const quick = { timeoutMs: 1500, retryDelayMs: 5 };

async function locked(name: string, content: string, args: string[] = []) {
  const p = project();
  server.answers[name] = content;
  const { code, out } = await run("cli.js", p.dir, ["add", name, server.url(name), ...args]);
  expect(out).toMatch(/^Locked/);
  expect(code).toBe(0);
  return p;
}
const statuses = async (dir: string, options = {}) => (await runCheck(dir, { ...quick, ...options })).map(({ status }) => status);

describe("update", () => {
  test("takes a change and names it", async () => {
    const p = await locked("a.json", rows(3));
    server.answers["a.json"] = rows(4);
    const { code, out } = await run("cli.js", p.dir, ["update"]);
    expect([code, out]).toEqual([0, "↑ a.json  1 added (4 rows)\n    + 3 n3\n"]);
    expect(p.read("a.json")).toBe(rows(4));
    expect(await statuses(p.dir)).toEqual(["fresh"]);
  });
  test("--dry-run writes nothing", async () => {
    const p = await locked("dry.json", rows(3));
    const before = p.read("data.lock");
    server.answers["dry.json"] = rows(4);
    const { out } = await run("cli.js", p.dir, ["update", "--dry-run"]);
    expect(out).toMatch(/1 added[\s\S]*Nothing was written/);
    expect([p.read("dry.json"), p.read("data.lock")]).toEqual([rows(3), before]);
  });
  test("leaves the file alone when the download looks wrong, --force takes it", async () => {
    const p = await locked("b.json", rows(1000));
    const before = p.read("data.lock");
    server.answers["b.json"] = "[]";
    const refused = await run("cli.js", p.dir, ["update"]);
    expect(refused.code).toBe(1);
    expect(refused.out).toMatch(/refused: only 0 of 1,000 rows are left/);
    expect([p.read("b.json"), p.read("data.lock")]).toEqual([rows(1000), before]);
    expect((await run("cli.js", p.dir, ["update", "--force"])).code).toBe(0);
    expect(p.read("b.json")).toBe("[]");
  });
  test("protects edits made here, --force overwrites them", async () => {
    const p = await locked("c.json", rows(2));
    p.write("c.json", '[{"id":9}]');
    expect((await runUpdate(p.dir, quick))[0]).toMatchObject({ outcome: "protected" });
    expect(p.read("c.json")).toBe('[{"id":9}]');
    await runUpdate(p.dir, { ...quick, force: true });
    expect(p.read("c.json")).toBe(rows(2));
  });
  test("restores a missing file, and one bad source does not stop the rest", async () => {
    const p = await locked("d.json", rows(2));
    server.answers["e.json"] = rows(2);
    await run("cli.js", p.dir, ["add", "deep/er/e.json", server.url("e.json")]);
    server.answers["d.json"] = 500;
    const { rmSync } = await import("node:fs");
    rmSync(join(p.dir, "deep"), { recursive: true });
    const results = await runUpdate(p.dir, quick);
    expect(results.map(({ outcome }) => outcome).sort()).toEqual(["failed", "restored"]);
    expect(p.read("deep/er/e.json")).toBe(rows(2));
    expect(readdirSync(p.dir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });
  test("a file that cannot be written does not spoil the others", async () => {
    const p = await locked("w1.json", rows(2));
    await run("cli.js", p.dir, ["add", "w2/w2.json", server.url("w1.json")]);
    server.answers["w1.json"] = rows(3);
    const { rmSync } = await import("node:fs");
    rmSync(join(p.dir, "w2"), { recursive: true });
    p.write("w2", "a file where a folder should be");
    const results = await runUpdate(p.dir, quick);
    expect(results.map(({ file, outcome }) => [file, outcome])).toEqual([["w1.json", "updated"], ["w2/w2.json", "failed"]]);
    expect((await runCheck(p.dir, quick))[0]!.status).toBe("fresh");
  });
  test("a file name that is not locked", async () => {
    const p = await locked("f.json", rows(2));
    const { code, out } = await run("cli.js", p.dir, ["update", "nope.json"]);
    expect([code, out]).toEqual([1, "Not in data.lock: nope.json\n"]);
  });
});

describe("check", () => {
  test("data that still matches is fresh, however old", async () => {
    const p = await locked("g.json", rows(2), ["--max-age", "30d"]);
    p.editLock((lock) => (lock.datasets["g.json"]!.fetchedAt = LONG_AGO));
    expect(await statuses(p.dir)).toEqual(["fresh"]);
    expect(await statuses(p.dir, { offline: true })).toEqual(["stale"]);
    server.answers["g.json"] = rows(3);
    const { code, out } = await run("cli.js", p.dir, ["check"]);
    expect(code).toBe(1);
    expect(out).toMatch(/✗ stale[\s\S]*1 added \(3 rows\)[\s\S]*\+ 2 n2/);
  });
  test("a source that is down or hangs is a warning until max-age", async () => {
    const p = await locked("h.json", rows(2), ["--max-age", "30d"]);
    server.answers["h.json"] = 503;
    expect(await statuses(p.dir)).toEqual(["unverified"]);
    expect(server.hits.filter((hit) => hit.endsWith("h.json"))).toHaveLength(4); // add, then three tries
    server.answers["h.json"] = () => {};
    const [result] = await runCheck(p.dir, quick);
    expect(result).toMatchObject({ status: "unverified", failed: false });
    expect(result!.detail).toMatch(/stopped answering for 1\.5 seconds/);
    expect((await runCheck(p.dir, { ...quick, strict: true }))[0]!.failed).toBe(true);
  });
  test("edited, broken and missing files", async () => {
    const p = await locked("i.json", rows(2));
    p.write("i.json", "{oops");
    expect((await runCheck(p.dir, quick))[0]).toMatchObject({ status: "modified", failed: true });
    const { rmSync } = await import("node:fs");
    rmSync(join(p.dir, "i.json"));
    expect(await statuses(p.dir)).toEqual(["missing"]);
  });
  test("a file that was brought up to date by hand", async () => {
    const p = await locked("hand.json", rows(2));
    server.answers["hand.json"] = rows(3);
    p.write("hand.json", rows(3));
    expect((await runCheck(p.dir, quick))[0]!.detail).toMatch(/matches upstream, but data\.lock/);
    expect((await runUpdate(p.dir, quick))[0]).toMatchObject({ outcome: "unchanged", renew: true });
    expect(await statuses(p.dir)).toEqual(["fresh"]);
  });
  test("line endings changed by git are not an edit", async () => {
    const p = await locked("list.txt", "a\nb\n");
    p.write("list.txt", "a\r\nb\r\n");
    expect(await statuses(p.dir)).toEqual(["fresh"]);
    expect((await runUpdate(p.dir, quick))[0]!.outcome).toBe("unchanged");
  });
  test("a slow download is fine as long as it keeps coming", async () => {
    const p = await locked("slow.json", rows(2));
    server.answers["slow.json"] = async (_request, response) => {
      for (const part of rows(2).match(/.{1,5}/g)!) {
        response.write(part);
        await new Promise((done) => setTimeout(done, 300));
      }
      response.end();
    };
    expect(await statuses(p.dir, { timeoutMs: 1500 })).toEqual(["fresh"]);
  });
  test("--json", async () => {
    const p = await locked("j.json", rows(2));
    const { out } = await run("cli.js", p.dir, ["check", "--json"]);
    expect(JSON.parse(out)).toMatchObject({ ok: true, results: [{ file: "j.json", status: "fresh" }] });
  });
});

describe("data.lock is not trusted", () => {
  test.each(["../evil.json", "/tmp/evil.json", "a/../../evil.json", ".git/config", ".GIT/hooks/x", "GIT~1/hooks/x", "sub/.git/config", ".git./x", ".git::$INDEX_ALLOCATION/x", "."])("%s", async (path) => {
    const p = await locked("k.json", rows(2));
    p.editLock((lock) => (lock.datasets = { [path]: lock.datasets["k.json"]! }));
    await expect(runUpdate(p.dir, quick)).rejects.toThrow(/outside the project/);
  });
  test("a linked folder that leads outside", async () => {
    const p = project();
    const outside = project();
    mkdirSync(join(p.dir, "data"));
    symlinkSync(outside.dir, join(p.dir, "data/link"), "junction");
    server.answers["l.json"] = rows(2);
    const { code, out } = await run("cli.js", p.dir, ["add", "data/link/l.json", server.url("l.json")]);
    expect(code).toBe(1);
    expect(out).toMatch(/outside the project/);
    expect(existsSync(join(outside.dir, "l.json"))).toBe(false);
  });
  test("a linked folder that leads into .git", async () => {
    const p = await locked("g1.json", rows(2));
    mkdirSync(join(p.dir, ".git"));
    symlinkSync(join(p.dir, ".git"), join(p.dir, "x"), "junction");
    p.editLock((lock) => (lock.datasets = { "x/commondir": lock.datasets["g1.json"]! }));
    await expect(runUpdate(p.dir, quick)).rejects.toThrow(/outside the project/);
    expect(readdirSync(join(p.dir, ".git"))).toEqual([]);
  });
  test("wrong values are explained", async () => {
    const p = await locked("m.json", rows(2));
    p.editLock((lock) => (lock.datasets["m.json"]!.source = "file:///etc/passwd"));
    await expect(runCheck(p.dir)).rejects.toThrow('"m.json" needs an http(s) source');
    p.write("data.lock", "{");
    await expect(runCheck(p.dir)).rejects.toThrow(/not valid JSON/);
  });
});

describe("add", () => {
  test("again, to change max-age: keeps edits made here", async () => {
    const p = await locked("again.json", rows(2));
    p.write("again.json", '[{"id":9}]');
    const args = ["add", "again.json", server.url("again.json"), "--max-age", "60d"];
    const { code, out } = await run("cli.js", p.dir, args);
    expect(code).toBe(1);
    expect(out).toMatch(/edited here since it was locked/);
    expect(p.read("again.json")).toBe('[{"id":9}]');
    expect((await run("cli.js", p.dir, [...args, "--force"])).code).toBe(0);
    expect(p.lock().datasets["again.json"]!.maxAge).toBe("60d");
  });
  test("unpacks .gz, keeps the old --source form, stores a clean name", async () => {
    const p = project();
    server.answers["n.json.gz"] = gzipSync(rows(2));
    const { code } = await run("cli.js", p.dir, ["add", "./data/../data/n.json", "--source", server.url("n.json.gz"), "--max-age", "2w"]);
    expect(code).toBe(0);
    expect(p.read("data/n.json")).toBe(rows(2));
    expect(p.lock().datasets["data/n.json"]).toMatchObject({ maxAge: "2w", normalize: "json" });
  });
  test("does not replace a file with something else", async () => {
    const p = project({ "o.json": rows(50) });
    server.answers["o.json"] = rows(3);
    const { code, out } = await run("cli.js", p.dir, ["add", "o.json", server.url("o.json")]);
    expect(code).toBe(1);
    expect(out).toMatch(/only 3 of 50 rows are left\. If that is right, add --force/);
    expect(p.read("o.json")).toBe(rows(50));
    expect(existsSync(join(p.dir, "data.lock"))).toBe(false);
  });
});

describe("init", () => {
  test("finds sources in the project, locks identical files, only suggests the rest", async () => {
    const p = project({
      "data/same.json": rows(20), "data/old.json": rows(20), "data/other.json": rows(20), "data/mine.json": "{}",
      "package.json": "{}", "node_modules/x/y.json": "[]",
      "README.md": ["same", "old", "other"].map((name) => `- [${name}](${server.url(`${name}.json`)}).`).join("\n"),
    });
    server.answers["same.json"] = rows(20);
    server.answers["old.json"] = rows(25);
    server.answers["other.json"] = JSON.stringify(Array.from({ length: 20 }, (_, id) => ({ id: id + 500 })));
    const { code, out } = await run("cli.js", p.dir, ["init", "--github"]);
    expect(code).toBe(0);
    expect(Object.keys(p.lock().datasets)).toEqual(["data/same.json"]);
    expect(out).toMatch(/data\/same\.json {2}locked: identical to .*\(linked in README\.md\)/);
    expect(out).toMatch(/data\/old\.json {2}behind: 100% of it is in|old\.json {2}behind: 99% of it is in/);
    expect(out).toMatch(/No source found for 2 data files[\s\S]*data\/mine\.json[\s\S]*data\/other\.json/);
    expect(out).not.toMatch(/package\.json|node_modules/);
    expect(p.read("data/old.json")).toBe(rows(20));
    expect(p.read(".github/workflows/freshlock.yml")).toMatch(/mode: pull-request/);
    expect((await run("cli.js", p.dir, ["init", "--github"])).out).toMatch(/already exists/);
  });
});

test("init --github in a subfolder writes the workflow where GitHub looks", async () => {
  const p = project({ "pkg/readme.md": "" });
  const { execFileSync } = await import("node:child_process");
  execFileSync("git", ["init", "-q"], { cwd: p.dir });
  await run("cli.js", join(p.dir, "pkg"), ["init", "--github"]);
  expect(p.read(".github/workflows/freshlock.yml").match(/working-directory: "pkg"/g)).toHaveLength(2);
});

test("wrong use: exit code 2 and a pointer to help", async () => {
  const p = project();
  for (const args of [["chekc"], ["check", "--jsn"], ["check", "--max-age", "3d"], ["add", "a.json"], ["check", "a.json"]]) {
    const { code, out } = await run("cli.js", p.dir, args);
    expect([code, /freshlock --help/.test(out)], args.join(" ")).toEqual([2, true]);
  }
  expect(await run("cli.js", p.dir, ["check"])).toEqual({ code: 1, out: "There is no data.lock here. Run: freshlock init\n" });
  expect((await run("cli.js", p.dir, ["--version"])).out).toMatch(/^\d+\.\d+\.\d+\n$/);
});
