// Makes the pictures in docs/ from real output of freshlock.
// Run: npm run build && npm install --no-save playwright && node design/pictures.mjs
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)("playwright");
const raw = async (path) => Buffer.from(await (await fetch(`https://raw.githubusercontent.com/${path}`)).arrayBuffer());
const yearOld = async (repository, path) => {
  const until = new Date(Date.now() - 365 * 86_400_000).toISOString();
  const [{ sha }] = await (await fetch(`https://api.github.com/repos/${repository}/commits?path=${path}&until=${until}&per_page=1`)).json();
  return raw(`${repository}/${sha}/${path}`);
};

// A project with a year-old list, a country file from before the euro in Bulgaria, and a price
// list whose server now asks for a login.
const countries = await raw("mledoze/countries/master/countries.json");
const before = JSON.parse(countries);
const old = JSON.parse(await yearOld("mledoze/countries", "countries.json"));
const bulgaria = (list) => list.find(({ cca2 }) => cca2 === "BG");
bulgaria(before).currencies = bulgaria(old).currencies;
const prices = `sku,price\n${Array.from({ length: 12 }, (_, i) => `A${i},${i + 1}.50`).join("\n")}\n`;
const blocklist = ["disposable-email-domains/disposable-email-domains", "disposable_email_blocklist.conf"];
const now = { "countries.json": JSON.stringify(before), "disposable-emails.txt": await yearOld(...blocklist), "prices.csv": prices };
const later = { "countries.json": countries, "disposable-emails.txt": await raw(`${blocklist[0]}/main/${blocklist[1]}`), "prices.csv": "<!doctype html><title>Log in</title>" };

let answers = now;
const server = createServer((request, response) => response.end(answers[request.url.slice(1)]));
await new Promise((done) => server.listen(0, done));
const project = mkdtempSync(join(tmpdir(), "freshlock-picture-"));
mkdirSync(join(project, "data"));
const run = (...args) => new Promise((done) =>
  execFile(process.execPath, [join(root, "dist/cli.js"), ...args], { cwd: project, env: { ...process.env, FORCE_COLOR: "1" } }, (_error, out, err) => done(out + err)));
for (const name of Object.keys(now)) await run("add", `data/${name}`, `http://localhost:${server.address().port}/${name}`);
answers = later;
const update = await run("update");
server.close();
rmSync(project, { recursive: true });

const COLORS = { 31: "bad", 32: "good", 33: "warn", 36: "new", 2: "dim" };
const toHtml = (text) => text.trimEnd()
  .replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/\u001b\[(\d+)m/g, (_match, code) => (COLORS[code] ? `<span class="${COLORS[code]}">` : "</span>"));
const terminal = (command, output) => `<pre><b>$ freshlock ${command}</b>\n${toHtml(output)}</pre>`;
const style = `<link rel="stylesheet" href="pictures.css">`;
const pages = {
  terminal: [980, `<body class="only">${terminal("update", update)}`],
  banner: [1280, `<body class="banner"><div><img src="../docs/icon.svg"><h1>Freshlock</h1><p>The data files you copied into your repo, kept up to date by pull request.</p></div>${terminal("update", update)}`],
};

const browser = await chromium.launch();
for (const [name, [width, body]] of Object.entries(pages)) {
  const file = join(root, `design/.${name}.html`);
  writeFileSync(file, `<!doctype html><meta charset="utf-8">${style}${body}`);
  const page = await browser.newPage({ viewport: { width, height: 640 }, deviceScaleFactor: name === "terminal" ? 2 : 1 });
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  const target = name === "banner" ? page : page.locator("pre");
  await target.screenshot({ path: join(root, `docs/${name}.png`) });
  rmSync(file);
}
await browser.close();
console.log(execFileSync("git", ["status", "--short", "docs"], { cwd: root, encoding: "utf8" }));
