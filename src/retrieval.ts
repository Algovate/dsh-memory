import type { MemoryRecord } from './types.js'

export interface MemoryVectorProvider {
  embed(text: string): Promise<readonly number[]>
}

export interface RankedMemory {
  record: MemoryRecord
  score: number
  lexicalScore: number
  vectorScore: number
}

export class HybridRetriever {
  constructor(private readonly vectorProvider?: MemoryVectorProvider) {}

  async rank(query: string, records: readonly MemoryRecord[], options: { limit?: number } = {}): Promise<RankedMemory[]> {
    const limit = options.limit ?? 8
    const queryTokens = tokenize(query)
    const queryVector = this.vectorProvider === undefined ? undefined : await this.vectorProvider.embed(query)
    const ranked = await Promise.all(records.map(async record => {
      const lexicalScore = lexicalMatch(queryTokens, tokenize(`${record.content} ${record.tags.join(' ')}`))
      const vectorScore = queryVector === undefined ? 0 : cosine(queryVector, await this.vectorProvider!.embed(record.content))
      const score = this.vectorProvider === undefined ? lexicalScore : lexicalScore * 0.45 + vectorScore * 0.55
      return { record, score, lexicalScore, vectorScore }
    }))
    return ranked.filter(item => item.score > 0 || query.trim().length === 0).sort((a, b) => b.score - a.score).slice(0, limit)
  }
}

function tokenize(text: string): string[] {
  return text.toLocaleLowerCase().split(/\s+/u).map(token => token.replace(/[^\p{L}\p{N}_-]/gu, '')).filter(Boolean)
}

function lexicalMatch(query: readonly string[], content: readonly string[]): number {
  if (query.length === 0) return 0.1
  const matched = query.filter(token => content.some(item => item.includes(token))).length
  return matched / query.length
}

function cosine(left: readonly number[], right: readonly number[]): number {
  if (left.length === 0 || left.length !== right.length) return 0
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index] ?? 0
    const b = right[index] ?? 0
    dot += a * b
    leftNorm += a * a
    rightNorm += b * b
  }
  if (leftNorm === 0 || rightNorm === 0) return 0
  return dot / Math.sqrt(leftNorm * rightNorm)
}
