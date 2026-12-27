import type { MemoryFilter, MemoryPatch } from './repository.ts';
import type { MemoryService } from './service.ts';
import type { MemoryExplanation, MemoryRecord } from './types.ts';
export interface MemoryUiSnapshot {
    records: MemoryRecord[];
    settings: ReturnType<MemoryService['settings']>;
}
export declare class MemoryManagementController {
    private readonly memory;
    constructor(memory: MemoryService);
    snapshot(filter?: MemoryFilter): Promise<MemoryUiSnapshot>;
    list(filter?: MemoryFilter): Promise<MemoryRecord[]>;
    detail(id: string): Promise<MemoryRecord | undefined>;
    explain(id: string): Promise<MemoryExplanation | undefined>;
    update(id: string, patch: MemoryPatch): Promise<MemoryRecord>;
    delete(id: string): Promise<void>;
    updateSettings(patch: Parameters<MemoryService['updateSettings']>[0]): Promise<ReturnType<MemoryService['settings']>>;
}
//# sourceMappingURL=ui.d.ts.map