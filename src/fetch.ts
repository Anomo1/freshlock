import { gunzipSync } from "node:zlib";
import { setTimeout as sleep } from "node:timers/promises";
import { clean } from "./text.js";

const MAX_BYTES = 200 * 1024 * 1024;
const MAX_DOWNLOAD_MS = 15 * 60_000;
const MAX_UNPACKED = 500 * 1024 * 1024;

export interface FetchOptions {
  /** How long upstream may stay silent. */
  timeoutMs?: number;
  retryDelayMs?: number;
}

/** Links people copy from the GitHub website show a page. This gives the file behind it. */
export function toFileUrl(url: string): string {
  return url.replace(
    /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+?)(?:\?.*)?$/,
    "https://raw.githubusercontent.com/$1/$2",
  );
}

/** An error that trying again later will not fix, such as 404. */
export class GoneError extends Error {}

async function download(url: string, timeoutMs: number): Promise<Buffer> {
  const stop = new AbortController();
  const giveUp = () => stop.abort(new Error(`upstream stopped answering for ${timeoutMs / 1000} seconds`));
  // Starts again with every part that arrives, so a large file on a slow line is fine.
  let silence = setTimeout(giveUp, timeoutMs);
  const longest = setTimeout(() => stop.abort(new Error("the download took too long")), MAX_DOWNLOAD_MS);
  try {
    const response = await fetch(url, {
      headers: { "user-agent": "freshlock (+https://github.com/Anomo1/freshlock)" },
      signal: stop.signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      const text = `upstream answered ${response.status} ${clean(response.statusText)}`;
      const temporary = response.status >= 500 || response.status === 429 || response.status === 408;
      throw temporary ? Object.assign(new Error(text), { retry: true }) : new GoneError(text);
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      clearTimeout(silence);
      silence = setTimeout(giveUp, timeoutMs);
      size += chunk.length;
      if (size > MAX_BYTES) throw new Error(`upstream sent more than ${MAX_BYTES / 1024 / 1024} MB`);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } finally {
    clearTimeout(silence);
    clearTimeout(longest);
  }
}

/** Downloads a source. Tries again after a server or network error, gives up on a server that hangs. */
export async function fetchSource(url: string, file = "", options: FetchOptions = {}): Promise<Buffer> {
  const { timeoutMs = 30_000, retryDelayMs = 500 } = options;
  for (let attempt = 0; ; attempt++) {
    try {
      const content = await download(url, timeoutMs);
      const packed = content[0] === 0x1f && content[1] === 0x8b && !file.endsWith(".gz");
      return packed ? gunzipSync(content, { maxOutputLength: MAX_UNPACKED }) : content;
    } catch (caught) {
      const error = caught as Error & { retry?: boolean; cause?: { code?: string } };
      const network = error.message === "fetch failed" || error.message === "terminated";
      if ((network || error.retry) && attempt < 2) {
        await sleep(retryDelayMs * 2 ** attempt);
        continue;
      }
      throw network ? new Error(`could not reach upstream (${error.cause?.code ?? "network error"})`) : error;
    }
  }
}

/** Runs the jobs with a few at a time and keeps their order. */
export async function inParallel<T, R>(items: T[], job: (item: T) => Promise<R>, width = 8): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await job(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, worker));
  return results;
}
