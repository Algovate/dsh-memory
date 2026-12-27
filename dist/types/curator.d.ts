import type { MemoryScope, MemoryType } from './types.ts';
import { MemoryRepository } from './repository.ts';
export interface CurationReport {
    scanned: number;
    duplicatesResolved: number;
}
export declare function normalizeMemoryContent(content: string): string;
export declare function curateMemories(repository: MemoryRepository, filter?: {
    scope?: MemoryScope;
    type?: MemoryType;
}): CurationReport;
//# sourceMappingURL=curator.d.ts.map