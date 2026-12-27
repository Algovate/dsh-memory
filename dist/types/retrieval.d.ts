import type { MemoryRecord } from './types.ts';
export interface MemoryVectorProvider {
    embed(text: string): Promise<readonly number[]>;
}
export interface RankedMemory {
    record: MemoryRecord;
    score: number;
    lexicalScore: number;
    vectorScore: number;
}
export declare class HybridRetriever {
    private readonly vectorProvider?;
    constructor(vectorProvider?: MemoryVectorProvider | undefined);
    rank(query: string, records: readonly MemoryRecord[], options?: {
        limit?: number;
    }): Promise<RankedMemory[]>;
}
//# sourceMappingURL=retrieval.d.ts.map