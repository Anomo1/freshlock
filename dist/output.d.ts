import { styleText } from "node:util";
import { type Lockfile } from "./lockfile.js";
type Style = Parameters<typeof styleText>[0];
export declare const paint: (style: Style, text: string) => string;
export declare const print: (text: string) => void;
export declare function needLockfile(dir: string): Lockfile;
export {};
