export declare function repositoryRoot(dir: string): string;
export interface Candidate {
    file: string;
    /** Places this file may come from, best guess first. */
    sources: {
        url: string;
        reason: string;
    }[];
}
/** Finds data files, and links with the same file name elsewhere in the project. */
export declare function discover(dir: string): Candidate[];
