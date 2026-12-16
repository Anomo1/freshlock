import { describe, expect, test } from "vitest";
import { diffContent, listChanges, overlap, summarize } from "../src/diff.js";
import { toFileUrl } from "../src/fetch.js";
import { findProblem } from "../src/guard.js";
import { fingerprints, hashContent } from "../src/normalize.js";
import { KNOWN_SOURCES, suggestSource } from "../src/registry.js";
import { code, pullRequestBody } from "../src/report.js";
import { command } from "../src/text.js";
import { evaluateStatus } from "../src/status.js";
import { parseCsv } from "../src/table.js";
import { rows } from "./helpers.js";

const b = (text: string) => Buffer.from(text);
const json = (value: unknown) => b(JSON.stringify(value));

describe("hash", () => {
  test("is the same one that 0.1 wrote", () => {
    expect(hashContent(b('{"b":1,"a":[{"d":null,"c":"x"}]}'), "json")).toBe(
      "sha256-8318f57073cb31bc81f91628e2d929f971135519b430a819fde076f2048f0725");
  });
  test("ignores JSON key order and whitespace, and CSV line endings", () => {
    expect(hashContent(b('{"a":1, "b":2}'), "json")).toBe(hashContent(b('{"b":2,"a":1}\n'), "json"));
    expect(hashContent(b("a,b\r\n1,2\r\n"), "csv")).toBe(hashContent(b("a,b\n1,2"), "csv"));
  });
  test("git may change line endings, and 0.1 rounded large numbers", () => {
    const [unix, windows] = ["a\nb\n", "a\r\nb\r\n"].map((text) => b(text));
    expect(fingerprints(windows!, "bytes")).toContain(hashContent(unix!, "bytes"));
    expect(fingerprints(unix!, "bytes")).toContain(hashContent(windows!, "bytes"));
    expect(fingerprints(b("\0\r\n"), "bytes")).toHaveLength(1);
    const rounded = "sha256-ad15c04ca32e9a609f96ffc74c5f4c5e6be07023d8eb3420fa829fc43c764877"; // what 0.1 stored
    expect(fingerprints(b("[12345678901234567890]"), "json")).toContain(rounded);
  });
  test("sees a change in a number too large for JavaScript", () => {
    expect(hashContent(b("[12345678901234567890]"), "json")).not.toBe(hashContent(b("[12345678901234567891]"), "json"));
  });
});

test("CSV: quotes, line breaks, separators", () => {
  expect(parseCsv('a,b\r\n"x, ""y""","1\n2"\r\n')).toEqual([["a", "b"], ['x, "y"', "1\n2"]]);
  expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  expect(parseCsv("a\tb\n1\t")).toEqual([["a", "b"], ["1", ""]]);
});

describe("diff", () => {
  test("names the rows and the fields", () => {
    const diff = diffContent(
      json([{ cca2: "US", name: { common: "United States" }, population: 331 }, { cca2: "AN", name: { common: "Antilles" } }]),
      json([{ cca2: "US", name: { common: "United States" }, population: 334 }, { cca2: "XK", name: { common: "Kosovo" } }]),
      "json",
    );
    expect(summarize(diff)).toBe("1 added, 1 removed, 1 changed (2 rows)");
    expect(listChanges(diff, 5).map(({ sign, text }) => `${sign} ${text}`)).toEqual([
      "+ XK Kosovo", "- AN Antilles", "~ US United States: population 331 → 334",
    ]);
  });
  test("CSV rows, with a key it finds itself", () => {
    const diff = diffContent(b("country,iso,rate\nBelgium,BE,21\nFrance,FR,20\n"), b("country,iso,rate\nBelgium,BE,6\nFrance,FR,20\n"), "csv");
    expect(listChanges(diff, 5)).toEqual([{ sign: "~", text: "Belgium: rate 21 → 6" }]);
  });
  test("a long list inside an object, with its version", () => {
    const list = (count: number) => JSON.parse(rows(count)) as unknown[];
    const diff = diffContent(json({ version: "1", items: list(12) }), json({ version: "2", items: list(13) }), "json");
    expect(listChanges(diff, 5).map(({ text }) => text)).toEqual(["12 n12", "top level: version 1 → 2"]);
  });
  test("an object as a map, plain lists, repeated lines, bytes", () => {
    expect(summarize(diffContent(json({ a: 1, b: 2 }), json({ a: 1, b: 3, c: 4 }), "json"))).toBe("1 added, 1 changed (3 entries)");
    expect(summarize(diffContent(json(["a", "b"]), json(["a", "c"]), "json"))).toBe("1 added, 1 removed (2 lines)");
    expect(summarize(diffContent(b("x\nx\ny"), b("x\ny"), "bytes"))).toBe("1 removed (2 lines)");
    expect(summarize(diffContent(b("\0a"), b("\0ab"), "bytes"))).toBe("2 to 3 bytes");
    expect(summarize(diffContent(json([{ id: 1 }, { id: 2 }]), json([{ id: 2 }, { id: 1 }]), "json"))).toMatch(/only order/);
  });
  test("the same list is compared before and after", () => {
    const list = (count: number, prefix: string) => Array.from({ length: count }, (_, i) => ({ id: prefix + i }));
    const file = (countries: number, cities: number) => json({ countries: list(countries, "c"), cities: list(cities, "t") });
    expect(summarize(diffContent(file(25, 24), file(25, 27), "json"))).toBe("3 added (27 rows)");
  });
  test("prefers a lasting name over a row number, and says what moved in a list", () => {
    const row = (n: number, id: string, also: string[]) => ({ url: `https://x.test/${id}`, rowNumber: n, licenseId: id, also });
    const diff = diffContent(json([row(1, "A", ["x", "y"]), row(2, "C", ["z"])]), json([row(1, "A", ["y", "x"]), row(2, "B", []), row(3, "C", ["z", "w"])]), "json");
    expect(listChanges(diff, 5).map(({ text }) => text)).toEqual(["B", "A: also in another order", "C: rowNumber 2 → 3, also +w"]);
  });
  test("fields that appear or disappear, rows without a name", () => {
    const diff = diffContent(json([{ id: 1, a: { x: 1 } }]), json([{ id: 1, a: { y: 2 } }]), "json");
    expect(listChanges(diff, 5)[0]!.text).toBe("1: a.x removed, a.y added: 2");
    const csv = diffContent(b("place,money\nA,X\nA,Y\nB,Y"), b("place,money\nA,X\nA,Y\nB,X"), "csv");
    expect(listChanges(csv, 5).map(({ sign, text }) => sign + text)).toEqual(["+B, X", "-B, Y"]);
  });
  test("control characters never reach a terminal or a log", () => {
    const diff = diffContent(json(["a"]), json(["a", "x\u001b[31m\n::error::y"]), "json");
    expect(listChanges(diff, 5)[0]!.text).not.toMatch(/[\u0000-\u001f]/);
    const lines = diffContent(b("a"), b("a\nx\u001b[31m‮y"), "bytes");
    expect(listChanges(lines, 5)[0]!.text).toBe("x [31m y");
  });
  test("overlap", () => {
    expect(overlap(diffContent(b(rows(100)), b(rows(110)), "json"))).toBe(1);
    expect(overlap(diffContent(b("a\nb"), b("c\nd"), "bytes"))).toBe(0);
  });
});

describe("guard", () => {
  const refuse = (file: string, mode: "json" | "csv" | "bytes", next: string, now: string | null = null) =>
    findProblem(file, mode, b(next), now === null ? null : b(now));
  test("refuses what is not the data", () => {
    expect(refuse("a.csv", "csv", "<!DOCTYPE html><p>Log in")).toMatch(/web page/);
    expect(refuse("a.json", "json", " \n")).toMatch(/empty/);
    expect(refuse("a.json", "json", '[{"id":1},')).toMatch(/valid JSON/);
    expect(refuse("a.json", "json", '{"message":"rate limit"}', rows(3))).toMatch(/shape/);
    expect(refuse("a.json", "json", rows(4), rows(10))).toBe("only 4 of 10 rows are left");
    expect(refuse("a.txt", "bytes", "a\nb", "a\nb\nc\nd\ne\nf\ng\nh\ni\nj")).toMatch(/only 2 of 10 lines/);
    expect(refuse("a.csv", "csv", "error,code\nlimit,429", "id,n\n1,a")).toMatch(/columns/);
  });
  test("also in small files", () => {
    expect(refuse("a.csv", "csv", "Rate limit exceeded", "id,n\n1,a")).toMatch(/columns/);
    expect(refuse("a.csv", "csv", "id,n", "id,n\n1,a")).toBe("only 0 of 1 rows are left");
    expect(refuse("a.json", "json", '{"message":"not found"}', '{"be":"Belgium"}')).toMatch(/none of the entries/);
  });
  test("is quick on hostile input", () => {
    const start = Date.now();
    expect(refuse("a.csv", "csv", Array.from({ length: 200_000 }, (_, i) => i).join(","))).toMatch(/more than 10000 columns/);
    hashContent(b("a" + "\n".repeat(400_000) + "b"), "csv");
    expect(Date.now() - start).toBeLessThan(1500);
  });
  test("accepts normal changes", () => {
    expect(refuse("a.json", "json", '{"v":1,"u":2,"items":[{"i":1},{"i":2},{"i":3},{"i":4}]}', '{"v":1,"u":2,"items":[{"i":1},{"i":2},{"i":3}]}')).toBeNull();
    expect(refuse("a.json", "json", '["a"]', "[]")).toBeNull();
    expect(refuse("a.json", "json", rows(5), rows(10))).toBeNull();
    expect(refuse("a.json", "json", rows(1), rows(3))).toBeNull();
    expect(refuse("a.csv", "csv", "id,n,x\n1,a,b", "id,n\n1,a")).toBeNull();
    expect(refuse("page.html", "bytes", "<html>")).toBeNull();
    expect(refuse("a.json", "json", rows(3), "{broken")).toBeNull();
  });
});

describe("status: agreement first, age second", () => {
  const status = (upstream: "same" | "different" | "unknown" | "skipped", maxAge?: string, here: "intact" | "edited" | "missing" = "intact") =>
    evaluateStatus({ here, upstream, fetchedAt: "2026-01-01T00:00:00Z", maxAge, now: new Date("2026-03-01") });
  test.each([
    ["same", "30d", "fresh"], ["different", "30d", "stale"], ["different", "90d", "drift"], ["different", undefined, "drift"],
    ["unknown", "30d", "stale"], ["unknown", "90d", "unverified"], ["skipped", "30d", "stale"], ["skipped", "90d", "fresh"],
  ] as const)("upstream %s, max-age %s: %s", (upstream, maxAge, expected) => {
    expect(status(upstream, maxAge)).toBe(expected);
  });
  test("the file here comes first", () => {
    expect(status("same", undefined, "missing")).toBe("missing");
    expect(status("same", undefined, "edited")).toBe("modified");
  });
});

test("only commands that every shell reads the same way are printed", () => {
  expect(command("add", "data/a-b.json", "https://x.test/a.json")).toBe("freshlock add data/a-b.json https://x.test/a.json");
  for (const part of ["$(calc).json", "a b.json", "a;b", "a&b", "`x`", "%PATH%", "a'b", 'a"b', "a|b", "~/a"]) expect(command("add", part)).toBeNull();
});

test("GitHub page links become file links", () => {
  expect(toFileUrl("https://github.com/o/r/blob/main/data/a.json?raw=true")).toBe("https://raw.githubusercontent.com/o/r/main/data/a.json");
  expect(toFileUrl("https://example.com/blob/a.json")).toBe("https://example.com/blob/a.json");
});

test("a known source always has the type of the file it is for", () => {
  for (const file of ["countries.json", "country-codes.csv", "currencies.csv", "languages.csv", "timezones.json", "airports.csv", "user-agents.json"]) {
    expect(suggestSource(`data/${file}`)?.source, file).toMatch(new RegExp(`\\.${file.split(".")[1]}(\\.gz)?$`));
  }
  expect(suggestSource("currencies.json")).toBeNull();
  expect(KNOWN_SOURCES.every(({ source }) => source.startsWith("https://"))).toBe(true);
});

test("text from upstream cannot format a pull request", () => {
  expect(code("a`@someone` [x](y)\n# big")).toBe("`a'@someone' [x](y) # big`");
  const diff = diffContent(json(["a"]), json(["a", "``` \n@everyone"]), "json");
  const body = pullRequestBody([{ file: "a.json", source: "https://x.test/a", outcome: "updated", diff }]);
  expect(body.match(/```/g)).toHaveLength(2);
});
