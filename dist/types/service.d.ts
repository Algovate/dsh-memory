import { Service, type Context } from '@deepseek-ai/cordis';
import { type CurationReport } from './curator.ts';
import { type MemoryVectorProvider } from './retrieval.ts';
import type { MemoryQuery, MemoryRecord, MemorySearchResult, MemoryStatusSnapshot, MemoryWriteInput, MemoryExplanation, MemoryRuntimeSettings, MemorySettingsPatch, MemoryActor, MemoryPermissionsConfig, MemoryTaskRef } from './types.ts';
import type { MemoryFilter, MemoryPatch, ImportReport } from './repository.ts';
export interface MemoryConfig {
    enabled?: boolean;
    databasePath?: string;
    autoCapture?: boolean;
    autoCurate?: boolean;
    autoInject?: boolean;
    maxBriefTokens?: number;
    permissions?: MemoryPermissionsConfig;
    vectorProvider?: MemoryVectorProvider;
}
export declare class MemoryService extends Service {
    static inject: string[];
    private readonly enabled;
    private autoCapture;
    private autoCurate;
    private autoInject;
    private maxBriefTokens;
    private readonly repository;
    private readonly permissions;
    private readonly retriever;
    private sessionsStarted;
    private sessionsEnded;
    private lastSessionId;
    private readonly activeSessions;
    private readonly pendingTasks;
    constructor(ctx: Context, config?: MemoryConfig);
    protected [Service.init](): Promise<void>;
    status(): MemoryStatusSnapshot;
    write(input: MemoryWriteInput, actor?: MemoryActor): Promise<MemoryRecord>;
    writeTaskMemory(task: MemoryTaskRef, input: Omit<MemoryWriteInput, 'task'>, actor?: MemoryActor): Promise<MemoryRecord>;
    search(query: MemoryQuery, actor?: MemoryActor): Promise<MemorySearchResult>;
    searchTaskMemories(task: MemoryTaskRef, actor?: MemoryActor): Promise<MemorySearchResult>;
    get(id: string, actor?: MemoryActor): Promise<MemoryRecord | undefined>;
    explain(id: string, actor?: MemoryActor): Promise<MemoryExplanation | undefined>;
    update(id: string, patch: MemoryPatch, actor?: MemoryActor): Promise<MemoryRecord>;
    forget(id: string, reason?: string, actor?: MemoryActor): Promise<void>;
    inspect(filter?: MemoryFilter, actor?: MemoryActor): Promise<MemoryRecord[]>;
    export(actor?: MemoryActor): Promise<string>;
    import(serialized: string, actor?: MemoryActor): Promise<ImportReport>;
    stats(): {
        total: number;
        active: number;
        pageCount: number;
        pageSize: number;
    };
    backup(destinationPath: string, actor?: MemoryActor): Promise<{
        path: string;
        records: number;
    }>;
    repair(actor?: MemoryActor): Promise<{
        ok: boolean;
        integrity: string;
    }>;
    curate(filter?: Pick<MemoryFilter, 'scope' | 'type'>): Promise<CurationReport>;
    settings(): MemoryRuntimeSettings;
    updateSettings(patch: MemorySettingsPatch): Promise<MemoryRuntimeSettings>;
    private canRead;
    private assertWriteAllowed;
    private ruleFor;
    private captureUserMessage;
    private buildBriefForMessages;
    private track;
    private recordSessionEnd;
}
//# sourceMappingURL=service.d.ts.map