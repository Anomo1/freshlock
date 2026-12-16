import { styleText } from "node:util";
import { LOCKFILE_NAME, readLockfile, type Lockfile } from "./lockfile.js";

type Style = Parameters<typeof styleText>[0];

const colored = Boolean(process.stdout.isTTY) && !process.env["NO_COLOR"];
export const paint = (style: Style, text: string) => (colored || process.env["FORCE_COLOR"] ? styleText(style, text, { validateStream: false }) : text);
export const print = (text: string) => console.log(text);

export function needLockfile(dir: string): Lockfile {
  const lock = readLockfile(dir);
  if (!lock) throw new Error(`There is no ${LOCKFILE_NAME} here. Run: freshlock init`);
  return lock;
}
