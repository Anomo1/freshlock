export interface KnownSource {
    match: RegExp;
    source: string;
    note: string;
}
/**
 * Data files that many projects copy, found by file name. `freshlock init` downloads
 * them and compares, because a matching name alone proves nothing.
 */
export declare const KNOWN_SOURCES: KnownSource[];
export declare function suggestSource(file: string): KnownSource | null;
