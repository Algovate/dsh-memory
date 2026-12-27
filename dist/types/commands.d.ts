import type { Context } from '@deepseek-ai/cordis';
import type { MemoryService } from './service.ts';
import type { MemoryRecord } from './types.ts';
export interface MemoryCommandResult {
    kind: 'success' | 'error';
    text: string;
}
export declare class MemoryCommandHandler {
    private readonly memory;
    constructor(memory: MemoryService);
    execute(rawInput: string): Promise<MemoryCommandResult>;
    private list;
    private search;
    private show;
    private explain;
    private forget;
    private update;
    private backup;
    private repair;
    private set;
}
export declare function formatRecords(records: readonly MemoryRecord[]): string;
export declare function usage(): string;
export declare function registerMemoryCommand(ctx: Context, memory: MemoryService): boolean;
//# sourceMappingURL=commands.d.ts.map