import type { MemoryQuery, MemoryRecord, MemorySearchResult, MemoryStatus, MemoryType, MemoryScope, MemorySensitivity, MemoryWriteInput, MemoryExplanation, MemoryTaskRef } from './types.ts';
export interface MemoryPatch {
    content?: string;
    confidence?: number;
    sensitivity?: MemorySensitivity;
    tags?: string[];
    status?: MemoryStatus;
    expiresAt?: string | null;
    supersedes?: string[];
    task?: MemoryTaskRef | null;
}
export interface MemoryFilter {
    scope?: MemoryScope;
    type?: MemoryType;
    status?: MemoryStatus;
    includeDeleted?: boolean;
}
export interface ImportReport {
    imported: number;
    skipped: number;
}
export declare class MemoryRepository {
    private readonly db;
    constructor(databasePath?: string);
    write(input: MemoryWriteInput): MemoryRecord;
    get(id: string): MemoryRecord | undefined;
    explain(id: string): MemoryExplanation | undefined;
    /** Rank eligible matches before applying the brief limit. Keep administrative search separate. */
    recall(query: string): MemoryRecord[];
    search(query: MemoryQuery): MemorySearchResult;
    update(id: string, patch: MemoryPatch): MemoryRecord;
    forget(id: string, _reason?: string): void;
    inspect(filter?: MemoryFilter): MemoryRecord[];
    export(): string;
    import(serialized: string): ImportReport;
    stats(): {
        total: number;
        active: number;
        pageCount: number;
        pageSize: number;
    };
    backup(destinationPath: string): {
        path: string;
        records: number;
    };
    repair(): {
        ok: boolean;
        integrity: string;
    };
    getSettings(): Record<string, unknown>;
    setSetting(key: string, value: unknown): void;
    close(): void;
    private insert;
}
//# sourceMappingURL=repository.d.ts.map