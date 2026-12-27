import type { MemoryRecord, MemoryScope, MemoryType } from './types.js'
import type { MemoryPatch } from './repository.js'
import { MemoryRepository } from './repository.js'

export interface CurationReport {
  scanned: number
  duplicatesResolved: number
}

export function normalizeMemoryContent(content: string): string {
  return content.trim().replace(/\s+/gu, ' ').toLocaleLowerCase()
}

export function curateMemories(repository: MemoryRepository, filter?: { scope?: MemoryScope; type?: MemoryType }): CurationReport {
  const records = repository.inspect({ ...filter, includeDeleted: false })
  const kept = new Map<string, MemoryRecord>()
  let duplicatesResolved = 0
  for (const record of records) {
    const key = `${record.scope}|${record.type}|${normalizeMemoryContent(record.content)}`
    const existing = kept.get(key)
    if (existing === undefined) {
      kept.set(key, record)
      continue
    }
    const patch: MemoryPatch = { status: 'superseded', supersedes: [existing.id] }
    repository.update(record.id, patch)
    duplicatesResolved += 1
  }
  return { scanned: records.length, duplicatesResolved }
}
