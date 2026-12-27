import type { MemorySource, MemoryWriteInput } from './types.ts';
export interface MemoryCandidate extends MemoryWriteInput {
    source: MemorySource;
}
export declare function extractMemoryCandidates(text: string, source: MemorySource): MemoryCandidate[];
//# sourceMappingURL=extractor.d.ts.map