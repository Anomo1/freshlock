import type { NormalizeMode } from "./lockfile.js";
import { sizeOf, toTables, unitOf, type Table } from "./table.js";
import { clean } from "./text.js";

const number = new Intl.NumberFormat("en-US");

/**
 * Why a download should not replace the data, or null if it looks right.
 * A server that answers 200 can still send a login page, half a file or nothing.
 */
export function findProblem(file: string, mode: NormalizeMode, next: Buffer, current: Buffer | null): string | null {
  const start = next.subarray(0, 2000).toString("utf8").trimStart().toLowerCase();
  if (start === "" && next.toString("utf8").trim() === "") return "upstream sent an empty file";
  if (/^(<!doctype html|<html)/.test(start) && !/\.(html?|xhtml)$/i.test(file)) {
    return "upstream sent a web page instead of data";
  }
  try {
    toTables(next, next, mode);
  } catch (error) {
    return `upstream did not send valid ${mode.toUpperCase()} (${clean((error as Error).message)})`;
  }
  if (!current) return null;
  let tables: [Table, Table];
  try {
    tables = toTables(current, next, mode);
  } catch {
    return null; // the copy here is broken, so there is nothing to compare with
  }

  const [before, after] = tables;
  if (before.kind !== after.kind) return `the shape changed: ${unitOf(before)} before, ${unitOf(after)} now`;
  const names = (table: Table) => (table.kind === "map" ? Object.keys(table.map) : table.kind === "rows" ? table.columns : undefined);
  const [had, has] = [names(before), new Set(names(after))];
  if (had?.length && !had.some((name) => has.has(name))) {
    return `none of the ${before.kind === "map" ? "entries" : "columns"} match any more`;
  }
  const [was, is] = [sizeOf(before), sizeOf(after)];
  if ((was > 0 && is === 0) || (was >= 10 && is < was / 2)) {
    return `only ${number.format(is)} of ${number.format(was)} ${unitOf(before)} are left`;
  }
  return null;
}
