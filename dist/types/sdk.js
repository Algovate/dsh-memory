export class MemorySdkServer {
    memory;
    constructor(memory) {
        this.memory = memory;
    }
    async handle(request) {
        try {
            const params = request.params ?? {};
            const actor = params.actor;
            switch (request.method) {
                case 'memory.write': return this.ok(request, await this.memory.write(params.input, actor));
                case 'memory.search': return this.ok(request, await this.memory.search(params.query, actor));
                case 'memory.writeTask': return this.ok(request, await this.memory.writeTaskMemory(params.task, params.input, actor));
                case 'memory.searchTask': return this.ok(request, await this.memory.searchTaskMemories(params.task, actor));
                case 'memory.get': return this.ok(request, await this.memory.get(String(params.id), actor));
                case 'memory.explain': return this.ok(request, await this.memory.explain(String(params.id), actor));
                case 'memory.update': return this.ok(request, await this.memory.update(String(params.id), params.patch, actor));
                case 'memory.forget': return this.ok(request, await this.memory.forget(String(params.id), String(params.reason ?? 'sdk'), actor));
                case 'memory.inspect': return this.ok(request, await this.memory.inspect(params.filter, actor));
                case 'memory.settings': return this.ok(request, this.memory.settings());
                case 'memory.updateSettings': return this.ok(request, await this.memory.updateSettings(params.patch));
                default: return { id: request.id, ok: false, error: { code: 'METHOD_NOT_FOUND', message: `Unknown method ${request.method}` } };
            }
        }
        catch (error) {
            return { id: request.id, ok: false, error: { code: 'REQUEST_FAILED', message: error instanceof Error ? error.message : String(error) } };
        }
    }
    ok(request, result) {
        return { id: request.id, ok: true, result };
    }
}
export class MemorySdkClient {
    send;
    nextId = 1;
    constructor(send) {
        this.send = send;
    }
    async write(input, actor) {
        return this.call('memory.write', { input, actor });
    }
    async search(query, actor) {
        return this.call('memory.search', { query, actor });
    }
    async writeTaskMemory(task, input, actor) {
        return this.call('memory.writeTask', { task, input, actor });
    }
    async searchTaskMemories(task, actor) {
        return this.call('memory.searchTask', { task, actor });
    }
    async get(id, actor) {
        return this.call('memory.get', { id, actor });
    }
    async explain(id, actor) {
        return this.call('memory.explain', { id, actor });
    }
    async update(id, patch, actor) {
        return this.call('memory.update', { id, patch, actor });
    }
    async forget(id, reason, actor) {
        return this.call('memory.forget', { id, reason, actor });
    }
    async inspect(filter, actor) {
        return this.call('memory.inspect', { filter, actor });
    }
    async settings() {
        return this.call('memory.settings', {});
    }
    async updateSettings(patch) {
        return this.call('memory.updateSettings', { patch });
    }
    async call(method, params) {
        const response = await this.send({ id: this.nextId++, method, params });
        if (!response.ok)
            throw new Error(`${response.error.code}: ${response.error.message}`);
        return response.result;
    }
}
//# sourceMappingURL=sdk.js.map