const UNIT_MS = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };
/** "30d", "12h", "45m" or "2w" in milliseconds. */
export function parseMaxAge(maxAge) {
    const match = /^(\d+)([mhdw])$/.exec(String(maxAge).trim());
    if (!match)
        throw new Error(`invalid max-age "${maxAge}" (use 30d, 12h, 45m or 2w)`);
    return Number(match[1]) * UNIT_MS[match[2]];
}
export function isPast(fetchedAt, maxAge, now) {
    return maxAge !== undefined && now.getTime() - Date.parse(fetchedAt) > parseMaxAge(maxAge);
}
export function ageInDays(fetchedAt, now) {
    return Math.max(0, Math.floor((now.getTime() - Date.parse(fetchedAt)) / UNIT_MS.d));
}
/** Time to confirm again, well before max-age runs out. */
export function isPastHalf(fetchedAt, maxAge, now) {
    return maxAge !== undefined && now.getTime() - Date.parse(fetchedAt) > parseMaxAge(maxAge) / 2;
}
