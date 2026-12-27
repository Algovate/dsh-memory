export class MemoryManagementController {
    memory;
    constructor(memory) {
        this.memory = memory;
    }
    async snapshot(filter) {
        return { records: await this.memory.inspect(filter), settings: this.memory.settings() };
    }
    async list(filter) {
        return this.memory.inspect(filter);
    }
    async detail(id) {
        return this.memory.get(id);
    }
    async explain(id) {
        return this.memory.explain(id);
    }
    async update(id, patch) {
        return this.memory.update(id, patch);
    }
    async delete(id) {
        await this.memory.forget(id, 'memory management UI');
    }
    async updateSettings(patch) {
        return this.memory.updateSettings(patch);
    }
}
//# sourceMappingURL=ui.js.map