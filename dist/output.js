import { styleText } from "node:util";
import { LOCKFILE_NAME, readLockfile } from "./lockfile.js";
const colored = Boolean(process.stdout.isTTY) && !process.env["NO_COLOR"];
export const paint = (style, text) => (colored || process.env["FORCE_COLOR"] ? styleText(style, text, { validateStream: false }) : text);
export const print = (text) => console.log(text);
export function needLockfile(dir) {
    const lock = readLockfile(dir);
    if (!lock)
        throw new Error(`There is no ${LOCKFILE_NAME} here. Run: freshlock init`);
    return lock;
}
