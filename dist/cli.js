#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { add } from "./commands/add.js";
import { countFailures, printCheck, runCheck } from "./commands/check.js";
import { init } from "./commands/init.js";
import { needsAttention, printUpdate, runUpdate } from "./commands/update.js";
import { print } from "./output.js";
const HELP = `freshlock: Dependabot for the data files in your repo

  freshlock init [--github]          Find data files and where they came from.
                                     --github also adds the workflow that opens pull requests
  freshlock add <file> <url>         Lock a file to its source and bring it up to date
      --max-age 30d                  How far it may fall behind before check fails
  freshlock check                    Compare every file with its lock and its source
      --strict                       Fail on any difference, also within max-age
      --offline                      Do not use the network
  freshlock update [file...]         Take what changed upstream
      --dry-run                      Only show it

  --force   add, update: accept a download that looks wrong, overwrite edits made here
  --json    check, update: print the result as JSON

Exit code 0: all good. 1: something needs you. 2: the command itself was wrong.
`;
class UsageError extends Error {
}
const OPTIONS = {
    "max-age": { type: "string" },
    source: { type: "string" },
    github: { type: "boolean" },
    strict: { type: "boolean" },
    offline: { type: "boolean" },
    "dry-run": { type: "boolean" },
    force: { type: "boolean" },
    json: { type: "boolean" },
    help: { type: "boolean", short: "h" },
    version: { type: "boolean", short: "v" },
};
const ALLOWED = {
    init: ["github", "offline"],
    add: ["max-age", "source", "force"],
    check: ["strict", "offline", "json"],
    update: ["dry-run", "force", "json"],
};
function parse() {
    try {
        return parseArgs({ allowPositionals: true, options: OPTIONS });
    }
    catch (error) {
        throw new UsageError(error.message);
    }
}
async function main() {
    const { values, positionals: [command, ...rest] } = parse();
    if (values.version) {
        print(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
        return 0;
    }
    if (values.help || !command || command === "help") {
        print(HELP);
        return 0;
    }
    const allowed = Object.hasOwn(ALLOWED, command) ? ALLOWED[command] : null;
    if (!allowed)
        throw new UsageError(`Unknown command "${command}"`);
    const wrong = Object.keys(values).find((name) => !allowed.includes(name));
    if (wrong)
        throw new UsageError(`"${command}" has no option --${wrong}`);
    if (rest.length && (command === "init" || command === "check"))
        throw new UsageError(`"${command}" takes no file names`);
    const dir = process.cwd();
    const json = (data) => print(JSON.stringify(data, null, 2));
    switch (command) {
        case "init":
            await init(dir, values);
            return 0;
        case "add": {
            const [file, url = values.source, extra] = rest;
            if (!file || !url || extra)
                throw new UsageError("Use: freshlock add <file> <url> [--max-age 30d]");
            await add(dir, file, { source: url, maxAge: values["max-age"], force: values.force });
            return 0;
        }
        case "check": {
            const results = await runCheck(dir, values);
            if (values.json)
                json({ ok: countFailures(results) === 0, results });
            else
                printCheck(results);
            return countFailures(results) ? 1 : 0;
        }
        default: {
            const results = await runUpdate(dir, { files: rest, force: values.force, dryRun: values["dry-run"] });
            if (values.json)
                json({ ok: !results.some(needsAttention), results });
            else
                printUpdate(results, values["dry-run"]);
            return results.some(needsAttention) ? 1 : 0;
        }
    }
}
// exitCode instead of exit(): leaving while sockets close crashes Node on Windows.
main().then((code) => {
    process.exitCode = code;
}, (error) => {
    console.error(error instanceof UsageError ? `${error.message}\nSee: freshlock --help` : error.message);
    process.exitCode = error instanceof UsageError ? 2 : 1;
});
