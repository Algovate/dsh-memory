import type { MemoryService } from './service.js'
import type { MemoryActor, MemoryQuery, MemorySettingsPatch, MemoryTaskRef, MemoryWriteInput } from './types.js'

export interface MemorySdkRequest {
  id: string | number
  method: string
  params?: Record<string, unknown>
}

export type MemorySdkResponse =
  | { id: string | number; ok: true; result: unknown }
  | { id: string | number; ok: false; error: { code: string; message: string } }

export class MemorySdkServer {
  constructor(private readonly memory: MemoryService) {}

  async handle(request: MemorySdkRequest): Promise<MemorySdkResponse> {
    try {
      const params = request.params ?? {}
      const actor = params.actor as MemoryActor | undefined
      switch (request.method) {
        case 'memory.write': return this.ok(request, await this.memory.write(params.input as MemoryWriteInput, actor))
        case 'memory.search': return this.ok(request, await this.memory.search(params.query as MemoryQuery, actor))
        case 'memory.writeTask': return this.ok(request, await this.memory.writeTaskMemory(params.task as MemoryTaskRef, params.input as Omit<MemoryWriteInput, 'task'>, actor))
        case 'memory.searchTask': return this.ok(request, await this.memory.searchTaskMemories(params.task as MemoryTaskRef, actor))
        case 'memory.get': return this.ok(request, await this.memory.get(String(params.id), actor))
        case 'memory.explain': return this.ok(request, await this.memory.explain(String(params.id), actor))
        case 'memory.update': return this.ok(request, await this.memory.update(String(params.id), params.patch as Parameters<MemoryService['update']>[1], actor))
        case 'memory.forget': return this.ok(request, await this.memory.forget(String(params.id), String(params.reason ?? 'sdk'), actor))
        case 'memory.inspect': return this.ok(request, await this.memory.inspect(params.filter as Parameters<MemoryService['inspect']>[0], actor))
        case 'memory.settings': return this.ok(request, this.memory.settings())
        case 'memory.updateSettings': return this.ok(request, await this.memory.updateSettings(params.patch as MemorySettingsPatch))
        default: return { id: request.id, ok: false, error: { code: 'METHOD_NOT_FOUND', message: `Unknown method ${request.method}` } }
      }
    } catch (error) {
      return { id: request.id, ok: false, error: { code: 'REQUEST_FAILED', message: error instanceof Error ? error.message : String(error) } }
    }
  }

  private ok(request: MemorySdkRequest, result: unknown): MemorySdkResponse {
    return { id: request.id, ok: true, result }
  }
}

export class MemorySdkClient {
  private nextId = 1

  constructor(private readonly send: (request: MemorySdkRequest) => Promise<MemorySdkResponse>) {}

  async write(input: MemoryWriteInput, actor?: MemoryActor) {
    return this.call('memory.write', { input, actor })
  }

  async search(query: MemoryQuery, actor?: MemoryActor) {
    return this.call('memory.search', { query, actor })
  }

  async writeTaskMemory(task: MemoryTaskRef, input: Omit<MemoryWriteInput, 'task'>, actor?: MemoryActor) {
    return this.call('memory.writeTask', { task, input, actor })
  }

  async searchTaskMemories(task: MemoryTaskRef, actor?: MemoryActor) {
    return this.call('memory.searchTask', { task, actor })
  }

  async get(id: string, actor?: MemoryActor) {
    return this.call('memory.get', { id, actor })
  }

  async explain(id: string, actor?: MemoryActor) {
    return this.call('memory.explain', { id, actor })
  }

  async update(id: string, patch: Parameters<MemoryService['update']>[1], actor?: MemoryActor) {
    return this.call('memory.update', { id, patch, actor })
  }

  async forget(id: string, reason?: string, actor?: MemoryActor) {
    return this.call('memory.forget', { id, reason, actor })
  }

  async inspect(filter?: Parameters<MemoryService['inspect']>[0], actor?: MemoryActor) {
    return this.call('memory.inspect', { filter, actor })
  }

  async settings() {
    return this.call('memory.settings', {})
  }

  async updateSettings(patch: MemorySettingsPatch) {
    return this.call('memory.updateSettings', { patch })
  }

  private async call<T = any>(method: string, params: Record<string, unknown>): Promise<T> {
    const response = await this.send({ id: this.nextId++, method, params })
    if (!response.ok) throw new Error(`${response.error.code}: ${response.error.message}`)
    return response.result as T
  }
}
