import type { NormalizeMode } from "./lockfile.js";
import { stableStringify } from "./normalize.js";
import { isObject, sizeOf, toTables, unitOf, type Row } from "./table.js";
import { clean } from "./text.js";

export interface Diff {
  /** What is counted: "rows", "entries", "lines" or "bytes". */
  unit: string;
  before: number;
  after: number;
  added: string[];
  removed: string[];
  /** Each field is described in words, e.g. "population 331 → 334". */
  changed: { name: string; fields: string[] }[];
}

const short = (value: unknown) => clean(value, 48);
const isScalar = (value: unknown) => typeof value === "string" || typeof value === "number";
const KEY_NAMES = ["id", "code", "key", "cca2", "alpha2", "iso2", "cca3", "alpha3", "iso3", "slug", "ident", "name"];

/**
 * A field that names every row exactly once, before and after. A row number would do that
 * too, so the field whose values survived best comes first.
 */
function findKey(before: Row[], after: Row[]): string | null {
  const sample = before[0] ?? after[0];
  if (!sample) return null;
  const valuesOf = (rows: Row[], field: string) => {
    const values = new Set<string>();
    for (const row of rows) {
      const value = row[field];
      if (!isScalar(value) || value === "" || values.has(String(value))) return null;
      values.add(String(value));
    }
    return values;
  };
  const keys = Object.keys(sample).slice(0, 100).flatMap((field) => {
    const [old, now] = [valuesOf(before, field), valuesOf(after, field)];
    if (!old || !now) return [];
    let kept = 0;
    for (const value of old) if (now.has(value)) kept++;
    const rank = KEY_NAMES.indexOf(field.toLowerCase());
    const unreadable = typeof sample[field] === "number" || /^https?:/.test(String(sample[field]));
    return [{ field, kept, rank: rank < 0 ? KEY_NAMES.length : rank, unreadable }];
  });
  const most = Math.max(0, ...keys.map(({ kept }) => kept));
  return keys
    .filter(({ kept }) => kept >= most * 0.95)
    .sort((a, b) => a.rank - b.rank || Number(a.unreadable) - Number(b.unreadable))[0]?.field ?? null;
}

/** "XK Kosovo" instead of "XK", when the row has a readable name. */
function nameOf(id: string, row: unknown): string {
  const name = isObject(row) ? row["name"] : undefined;
  const readable = isObject(name) ? name["common"] : name;
  return short(typeof readable === "string" && readable !== id ? `${id} ${readable}` : id);
}

function describeList(before: unknown[], after: unknown[]): string {
  const [old, now] = [before.map(stableStringify), after.map(stableStringify)];
  const { added, removed } = compareLists(old, now);
  const list = (sign: string, items: string[]) =>
    items.length > 3 ? [`${items.length} ${sign === "+" ? "added" : "removed"}`] : items.map((item) => sign + short(item.replace(/^"(.*)"$/, "$1")));
  return [...list("+", added), ...list("-", removed)].join(" ") || "in another order";
}

function compareFields(before: unknown, after: unknown, path = ""): string[] {
  if (isObject(before) && isObject(after)) {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((field) =>
      compareFields(before[field], after[field], path ? `${path}.${field}` : field));
  }
  if (stableStringify(before) === stableStringify(after)) return [];
  const label = path ? `${short(path)} ` : "";
  if (before === undefined) return [`${label}added: ${short(after)}`];
  if (after === undefined) return [`${label}removed`];
  if (Array.isArray(before) && Array.isArray(after)) return [label + describeList(before, after)];
  return [`${label}${short(before)} → ${short(after)}`];
}

type Changes = Pick<Diff, "added" | "removed" | "changed">;

function compareMaps(before: Map<string, unknown>, after: Map<string, unknown>): Changes {
  const changes: Changes = { added: [], removed: [], changed: [] };
  for (const [id, row] of after) {
    if (!before.has(id)) changes.added.push(nameOf(id, row));
    else {
      const fields = compareFields(before.get(id), row);
      if (fields.length) changes.changed.push({ name: nameOf(id, row), fields });
    }
  }
  for (const [id, row] of before) if (!after.has(id)) changes.removed.push(nameOf(id, row));
  return changes;
}

/** Compares without names. The same line twice counts twice. */
function compareLists(before: string[], after: string[]): Changes {
  const left = new Map<string, number>();
  for (const line of before) left.set(line, (left.get(line) ?? 0) + 1);
  const added: string[] = [];
  for (const line of after) {
    const count = left.get(line) ?? 0;
    if (count) left.set(line, count - 1);
    else added.push(clean(line, 90));
  }
  const removed = [...left].flatMap(([line, count]) => Array<string>(count).fill(clean(line, 90)));
  return { added, removed, changed: [] };
}

/** A row without a name of its own: short values in column order, or JSON. */
const showRow = (row: Row) => {
  const values = Object.values(row);
  return values.every((value) => typeof value === "string") ? JSON.stringify(values).slice(2, -2).replaceAll('","', ", ") : stableStringify(row);
};

function compareRows(before: Row[], after: Row[]): Changes {
  const key = findKey(before, after);
  if (!key) return compareLists(before.map(showRow), after.map(showRow));
  const byKey = (rows: Row[]) => new Map(rows.map((row) => [String(row[key]), row as unknown]));
  return compareMaps(byKey(before), byKey(after));
}

export function diffContent(before: Buffer, after: Buffer, mode: NormalizeMode): Diff {
  let tables;
  try {
    tables = toTables(before, after, mode);
  } catch {
    tables = toTables(before, after, "bytes"); // the old copy does not parse
  }
  const [old, now] = tables;
  const diff: Diff = {
    unit: unitOf(now), before: sizeOf(old), after: sizeOf(now), added: [], removed: [], changed: [],
  };
  if (old.kind === "rows" && now.kind === "rows") {
    Object.assign(diff, compareRows(old.rows, now.rows));
    const rest = compareFields(old.rest, now.rest);
    if (rest.length) diff.changed.unshift({ name: "top level", fields: rest });
  } else if (old.kind === "map" && now.kind === "map") {
    Object.assign(diff, compareMaps(new Map(Object.entries(old.map)), new Map(Object.entries(now.map))));
  } else if (old.kind === "lines" && now.kind === "lines") {
    Object.assign(diff, compareLists(old.lines, now.lines));
  }
  return diff;
}

/** Share of the old content that is still there, from 0 to 1. */
export function overlap(diff: Diff): number {
  return Math.max(0, diff.before - diff.removed.length) / Math.max(1, diff.before);
}

const number = new Intl.NumberFormat("en-US");

export function summarize({ unit, before, after, added, removed, changed }: Diff): string {
  const parts = [
    added.length && `${number.format(added.length)} added`,
    removed.length && `${number.format(removed.length)} removed`,
    changed.length && `${number.format(changed.length)} changed`,
  ].filter(Boolean);
  if (unit === "bytes") return `${number.format(before)} to ${number.format(after)} bytes`;
  return parts.length ? `${parts.join(", ")} (${number.format(after)} ${unit})` : `only order or formatting changed (${number.format(after)} ${unit})`;
}

export interface DiffLine {
  sign: "+" | "-" | "~";
  text: string;
}

/** The changes one by one, at most `limit` of each sort. */
export function listChanges(diff: Diff, limit: number): DiffLine[] {
  const lines: DiffLine[] = [];
  const list = <T>(sign: DiffLine["sign"], items: T[], show: (item: T) => string) => {
    for (const item of items.slice(0, limit)) lines.push({ sign, text: show(item) });
    if (items.length > limit) lines.push({ sign, text: `and ${number.format(items.length - limit)} more` });
  };
  list("+", diff.added, String);
  list("-", diff.removed, String);
  list("~", diff.changed, ({ name, fields }) => {
    const more = fields.length > 3 ? `, and ${fields.length - 3} more fields` : "";
    return `${name}: ${fields.slice(0, 3).join(", ")}${more}`;
  });
  return lines;
}
