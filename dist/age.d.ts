/** "30d", "12h", "45m" or "2w" in milliseconds. */
export declare function parseMaxAge(maxAge: string): number;
export declare function isPast(fetchedAt: string, maxAge: string | undefined, now: Date): boolean;
export declare function ageInDays(fetchedAt: string, now: Date): number;
/** Time to confirm again, well before max-age runs out. */
export declare function isPastHalf(fetchedAt: string, maxAge: string | undefined, now: Date): boolean;
