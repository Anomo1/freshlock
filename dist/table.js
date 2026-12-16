import { isBinary, parseJson } from "./normalize.js";
const MAX_COLUMNS = 10_000;
export const isObject = (value) => value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
const isRowList = (value) => Array.isArray(value) && value.every(isObject);
/** RFC 4180: quoted fields may hold separators, quotes and line breaks. */
export function parseCsv(text) {
    const firstLine = text.slice(0, text.search(/[\r\n]|$/));
    const count = (separator) => firstLine.split(separator).length;
    const separator = [",", ";", "\t"].reduce((best, other) => (count(other) > count(best) ? other : best));
    const records = [];
    let record = [];
    let field = "";
    let quoted = false;
    const endField = () => {
        if (record.push(field) > MAX_COLUMNS)
            throw new Error(`more than ${MAX_COLUMNS} columns`);
        field = "";
    };
    const endRecord = () => {
        endField();
        if (record.length > 1 || record[0] !== "")
            records.push(record);
        record = [];
    };
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (quoted) {
            if (char !== '"')
                field += char;
            else if (text[i + 1] === '"')
                field += text[++i];
            else
                quoted = false;
        }
        else if (char === '"' && field === "")
            quoted = true;
        else if (char === separator)
            endField();
        else if (char === "\n")
            endRecord();
        else if (char !== "\r")
            field += char;
    }
    if (field !== "" || record.length > 0)
        endRecord();
    return records;
}
function csvTable(text) {
    const [header = [], ...records] = parseCsv(text);
    const seen = new Set();
    const columns = header.map((name, i) => {
        const unique = name && !seen.has(name) ? name : `${name || "column"} ${i + 1}`;
        seen.add(unique);
        return unique;
    });
    const rows = records.map((record) => Object.fromEntries(columns.map((name, i) => [name, record[i] ?? ""])));
    return { kind: "rows", rows, columns, rest: {} };
}
/** In { "version": "3.1", "licenses": [ …700 rows… ] } the long list is the data. Same choice for both versions. */
function findMainList(before, after) {
    const length = (value) => (Array.isArray(value) ? value.length : 0);
    return Object.keys(after)
        .filter((key) => isRowList(after[key]) && (isRowList(before[key]) || before === after))
        .map((key) => ({ key, rows: Math.max(length(before[key]), length(after[key])) }))
        .filter(({ rows }) => rows > Object.keys(after).length)
        .sort((a, b) => b.rows - a.rows || (a.key < b.key ? -1 : 1))[0]?.key;
}
function jsonTables(before, after) {
    if (isObject(before) && isObject(after)) {
        const list = findMainList(before, after);
        const table = (value) => {
            if (list === undefined)
                return { kind: "map", map: value };
            const { [list]: rows, ...rest } = value;
            return { kind: "rows", rows: rows, rest };
        };
        return [table(before), table(after)];
    }
    const bothRows = isRowList(before) && isRowList(after);
    const table = (value) => {
        if (bothRows)
            return { kind: "rows", rows: value, rest: {} };
        if (isObject(value))
            return { kind: "map", map: value };
        return { kind: "lines", lines: (Array.isArray(value) ? value : [value]).map((item) => JSON.stringify(item) ?? "null") };
    };
    return [table(before), table(after)];
}
function textTable(content, mode) {
    if (isBinary(content))
        return { kind: "binary", size: content.length };
    const text = content.toString("utf8").replace(/^﻿/, "");
    if (mode === "csv")
        return csvTable(text);
    return { kind: "lines", lines: text.split(/\r?\n/).filter((line) => line.trim() !== "") };
}
/** Reads two versions of a file in the same way, so that they can be compared. */
export function toTables(before, after, mode) {
    if (mode !== "json")
        return [textTable(before, mode), textTable(after, mode)];
    const first = parseJson(before);
    return jsonTables(first, before === after ? first : parseJson(after));
}
export function sizeOf(table) {
    if (table.kind === "rows")
        return table.rows.length;
    if (table.kind === "map")
        return Object.keys(table.map).length;
    if (table.kind === "lines")
        return table.lines.length;
    return table.size;
}
export function unitOf(table) {
    return { rows: "rows", map: "entries", lines: "lines", binary: "bytes" }[table.kind];
}
