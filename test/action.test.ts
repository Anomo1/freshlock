import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { cleanUp, project, rows, run, useServer } from "./helpers.js";

cleanUp();
const server = useServer();
const git = (dir: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t.test", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** A clone with one locked file, its remote, and a GitHub that remembers its pull requests. */
async function repository(name: string) {
  const remote = project().dir;
  git(remote, "init", "--bare", "-b", "main");
  const p = project();
  git(p.dir, "clone", remote, ".");
  git(p.dir, "checkout", "-B", "main");
  server.answers[name] = rows(20);
  await run("cli.js", p.dir, ["add", `data/${name}`, server.url(name)]);
  git(p.dir, "add", "-A");
  git(p.dir, "commit", "-m", "start");
  git(p.dir, "push", "origin", "main");

  const pulls: { title: string; body: string; head: string; base: string }[] = [];
  let refuse = false;
  let open = false;
  const address = { number: 7, html_url: "https://github.test/pull/7" };
  server.answers["repos/o/r/pulls"] = (request, response, body) => {
    if (request.method === "GET") return response.end(JSON.stringify(open ? [address] : []));
    if (refuse) {
      response.statusCode = 403;
      return response.end('{"message":"GitHub Actions is not permitted to create or approve pull requests."}');
    }
    pulls.push(JSON.parse(body));
    open = true;
    response.end(JSON.stringify(address));
  };
  server.answers["repos/o/r/pulls/7"] = (_request, response, body) => {
    const change = JSON.parse(body);
    if (change.state === "closed") open = false;
    else Object.assign(pulls.at(-1)!, change);
    response.end(JSON.stringify(address));
  };
  return {
    ...p, remote, pulls, isOpen: () => open,
    refusePulls: () => (refuse = true),
    async action(mode: string) {
      git(p.dir, "checkout", "-f", "main");
      p.write("../" + p.dir.split(/[/\\]/).pop() + ".out", "");
      const result = await run("action.js", p.dir, [], {
        GITHUB_WORKSPACE: p.dir, GITHUB_REPOSITORY: "o/r", GITHUB_REF_NAME: "main",
        GITHUB_API_URL: server.url("").slice(0, -1), GITHUB_OUTPUT: `${p.dir}.out`, GITHUB_STEP_SUMMARY: "",
        INPUT_MODE: mode, INPUT_TOKEN: "t", "INPUT_WORKING-DIRECTORY": ".",
      });
      return { ...result, outputs: p.read(join("..", `${p.dir.split(/[/\\]/).pop()}.out`)) };
    },
  };
}

describe("pull-request", () => {
  test("opens one, leaves it alone while nothing new happens, then updates it", async () => {
    const r = await repository("a.json");
    const quiet = await r.action("pull-request");
    expect([quiet.code, r.pulls.length]).toEqual([0, 0]);
    expect(quiet.outputs).toBe("changed=false\n");

    server.answers["a.json"] = rows(21);
    const first = await r.action("pull-request");
    expect(first.out).toMatch(/Opened https:\/\/github\.test\/pull\/7/);
    expect(first.outputs).toBe("changed=true\npull-request-url=https://github.test/pull/7\n");
    expect(r.pulls).toHaveLength(1);
    expect(r.pulls[0]).toMatchObject({ title: "Update a.json", head: "freshlock/update", base: "main" });
    expect(r.pulls[0]!.body).toMatch(/1 added \(21 rows\)[\s\S]*\+ 20 n20/);
    expect(git(r.remote, "--git-dir=.", "show", "freshlock/update:data/a.json")).toBe(rows(21));
    expect(git(r.remote, "--git-dir=.", "show", "main:data/a.json")).toBe(rows(20));
    const commit = git(r.remote, "--git-dir=.", "rev-parse", "freshlock/update");

    const again = await r.action("pull-request");
    expect(again.out).toMatch(/already has these changes/);
    expect(git(r.remote, "--git-dir=.", "rev-parse", "freshlock/update")).toBe(commit);

    server.answers["a.json"] = rows(22);
    expect((await r.action("pull-request")).out).toMatch(/Updated/);
    expect(r.pulls).toHaveLength(1);
    expect(r.pulls[0]!.body).toMatch(/2 added \(22 rows\)/);
  });

  test("takes back what upstream took back, and closes when nothing is left", async () => {
    const r = await repository("e.json");
    server.answers["f.json"] = rows(20);
    await run("cli.js", r.dir, ["add", "data/f.json", server.url("f.json")]);
    git(r.dir, "add", "-A");
    git(r.dir, "commit", "-m", "second");
    server.answers["e.json"] = rows(21);
    server.answers["f.json"] = rows(30);
    await r.action("pull-request");
    expect(r.pulls[0]!.title).toBe("Update 2 data files");

    server.answers["f.json"] = rows(20);
    await r.action("pull-request");
    expect(r.pulls[0]!.title).toBe("Update e.json");
    expect(git(r.remote, "--git-dir=.", "show", "freshlock/update:data/f.json")).toBe(rows(20));

    server.answers["e.json"] = 503;
    await r.action("pull-request");
    expect(r.isOpen()).toBe(true);
    server.answers["e.json"] = rows(20);
    expect((await r.action("pull-request")).out).toMatch(/Closed/);
    expect(r.isOpen()).toBe(false);
  });

  test("confirms files before their max-age runs out", async () => {
    const r = await repository("g.json");
    r.editLock((lock) => Object.assign(lock.datasets["data/g.json"]!, { maxAge: "30d", fetchedAt: new Date(Date.now() - 20 * 86_400_000).toISOString() }));
    git(r.dir, "commit", "-am", "older");
    const { outputs } = await r.action("pull-request");
    expect(outputs).toMatch(/changed=false/);
    expect(r.pulls[0]!.title).toBe("Confirm data files");
    expect(git(r.remote, "--git-dir=.", "diff", "--name-only", "main", "freshlock/update")).toBe("data.lock");
  });

  test("a source that is gone fails the job, one that is down does not", async () => {
    const r = await repository("h.json");
    server.answers["h.json"] = 503;
    expect((await r.action("pull-request")).code).toBe(0);
    server.answers["h.json"] = 404;
    expect((await r.action("pull-request")).code).toBe(1);
  });

  test("text from a download is printed with workflow commands switched off", async () => {
    const r = await repository("i.json");
    server.answers["i.json"] = JSON.stringify([...JSON.parse(rows(20)), { id: "##[set-output name=x]y", name: "\n::error::z" }]);
    const lines = (await r.action("pull-request")).out.split("\n");
    const token = /^::stop-commands::(.+)$/.exec(lines[0]!)![1];
    const hostile = lines.findIndex((line) => line.includes("##["));
    expect(hostile).toBeGreaterThan(0);
    expect(lines.indexOf(`::${token}::`)).toBeGreaterThan(hostile);
    expect(lines.filter((line) => line.startsWith("::error"))).toEqual([]);
  });

  test("a refused download fails the job and opens nothing", async () => {
    const r = await repository("b.json");
    server.answers["b.json"] = "<html>Sign in</html>";
    const { code, out } = await r.action("pull-request");
    expect(code).toBe(1);
    expect(out).toMatch(/::error file=data\/b\.json::refused: upstream sent a web page/);
    expect(r.pulls).toHaveLength(0);
  });

  test("explains the repository setting it needs", async () => {
    const r = await repository("c.json");
    r.refusePulls();
    server.answers["c.json"] = rows(21);
    const { code, out } = await r.action("pull-request");
    expect(code).toBe(1);
    expect(out).toMatch(/::error::GitHub answered 403.*Settings, Actions, General/);
  });
});

test("check: warns on a change, fails on an edit", async () => {
  const r = await repository("d.json");
  server.answers["d.json"] = rows(21);
  const drift = await r.action("check");
  expect(drift.code).toBe(0);
  expect(drift.out).toMatch(/::warning file=data\/d\.json::drift/);
  r.write("data/d.json", "[]");
  git(r.dir, "commit", "-am", "edit");
  const edited = await r.action("check");
  expect(edited.code).toBe(1);
  expect(edited.out).toMatch(/::error file=data\/d\.json::modified/);
  expect((await r.action("chekc")).out).toMatch(/Unknown mode/);
});
