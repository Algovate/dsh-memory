import type { MemoryService } from './service.ts';
import type { MemoryActor, MemoryQuery, MemorySettingsPatch, MemoryTaskRef, MemoryWriteInput } from './types.ts';
export interface MemorySdkRequest {
    id: string | number;
    method: string;
    params?: Record<string, unknown>;
}
export type MemorySdkResponse = {
    id: string | number;
    ok: true;
    result: unknown;
} | {
    id: string | number;
    ok: false;
    error: {
        code: string;
        message: string;
    };
};
export declare class MemorySdkServer {
    private readonly memory;
    constructor(memory: MemoryService);
    handle(request: MemorySdkRequest): Promise<MemorySdkResponse>;
    private ok;
}
export declare class MemorySdkClient {
    private readonly send;
    private nextId;
    constructor(send: (request: MemorySdkRequest) => Promise<MemorySdkResponse>);
    write(input: MemoryWriteInput, actor?: MemoryActor): Promise<any>;
    search(query: MemoryQuery, actor?: MemoryActor): Promise<any>;
    writeTaskMemory(task: MemoryTaskRef, input: Omit<MemoryWriteInput, 'task'>, actor?: MemoryActor): Promise<any>;
    searchTaskMemories(task: MemoryTaskRef, actor?: MemoryActor): Promise<any>;
    get(id: string, actor?: MemoryActor): Promise<any>;
    explain(id: string, actor?: MemoryActor): Promise<any>;
    update(id: string, patch: Parameters<MemoryService['update']>[1], actor?: MemoryActor): Promise<any>;
    forget(id: string, reason?: string, actor?: MemoryActor): Promise<any>;
    inspect(filter?: Parameters<MemoryService['inspect']>[0], actor?: MemoryActor): Promise<any>;
    settings(): Promise<any>;
    updateSettings(patch: MemorySettingsPatch): Promise<any>;
    private call;
}
//# sourceMappingURL=sdk.d.ts.map