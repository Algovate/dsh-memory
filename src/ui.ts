import type { MemoryFilter, MemoryPatch } from './repository.ts'
import type { MemoryService } from './service.ts'
import type { MemoryExplanation, MemoryRecord } from './types.ts'

export interface MemoryUiSnapshot {
  records: MemoryRecord[]
  settings: ReturnType<MemoryService['settings']>
}

export class MemoryManagementController {
  constructor(private readonly memory: MemoryService) {}

  async snapshot(filter?: MemoryFilter): Promise<MemoryUiSnapshot> {
    return { records: await this.memory.inspect(filter), settings: this.memory.settings() }
  }

  async list(filter?: MemoryFilter): Promise<MemoryRecord[]> {
    return this.memory.inspect(filter)
  }

  async detail(id: string): Promise<MemoryRecord | undefined> {
    return this.memory.get(id)
  }

  async explain(id: string): Promise<MemoryExplanation | undefined> {
    return this.memory.explain(id)
  }

  async update(id: string, patch: MemoryPatch): Promise<MemoryRecord> {
    return this.memory.update(id, patch)
  }

  async delete(id: string): Promise<void> {
    await this.memory.forget(id, 'memory management UI')
  }

  async updateSettings(patch: Parameters<MemoryService['updateSettings']>[0]): Promise<ReturnType<MemoryService['settings']>> {
    return this.memory.updateSettings(patch)
  }
}
