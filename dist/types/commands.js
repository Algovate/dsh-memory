export class MemoryCommandHandler {
    memory;
    constructor(memory) {
        this.memory = memory;
    }
    async execute(rawInput) {
        const input = rawInput.trim();
        if (input.length === 0 || input === 'help')
            return { kind: 'success', text: usage() };
        const [command, ...args] = input.split(/\s+/u);
        switch (command) {
            case 'list': return this.list(args[0]);
            case 'search': return this.search(args.join(' '));
            case 'show': return this.show(args[0]);
            case 'explain': return this.explain(args[0]);
            case 'forget': return this.forget(args[0]);
            case 'update': return this.update(args[0], args.slice(1).join(' '));
            case 'set': return this.set(args[0], args[1]);
            case 'backup': return this.backup(args[0]);
            case 'repair': return this.repair();
            case 'status': return { kind: 'success', text: JSON.stringify({ ...this.memory.status(), ...this.memory.settings(), storage: this.memory.stats() }, null, 2) };
            default: return { kind: 'error', text: `Unknown /memory command: ${command}\n${usage()}` };
        }
    }
    async list(scope) {
        const records = await this.memory.inspect(scope === undefined ? undefined : { scope: scope });
        return { kind: 'success', text: formatRecords(records) || 'No memories.' };
    }
    async search(query) {
        if (query.length === 0)
            return { kind: 'error', text: 'Usage: /memory search <query>' };
        const records = (await this.memory.search({ query })).records;
        return { kind: 'success', text: formatRecords(records) || 'No matching memories.' };
    }
    async show(id) {
        if (id === undefined)
            return { kind: 'error', text: 'Usage: /memory show <id>' };
        const record = await this.memory.get(id);
        return record === undefined ? { kind: 'error', text: `Memory not found: ${id}` } : { kind: 'success', text: JSON.stringify(record, null, 2) };
    }
    async explain(id) {
        if (id === undefined)
            return { kind: 'error', text: 'Usage: /memory explain <id>' };
        const explanation = await this.memory.explain(id);
        return explanation === undefined ? { kind: 'error', text: `Memory not found: ${id}` } : { kind: 'success', text: JSON.stringify(explanation, null, 2) };
    }
    async forget(id) {
        if (id === undefined)
            return { kind: 'error', text: 'Usage: /memory forget <id>' };
        if (await this.memory.get(id) === undefined)
            return { kind: 'error', text: `Memory not found: ${id}` };
        await this.memory.forget(id, 'slash command');
        return { kind: 'success', text: `Forgot ${id}.` };
    }
    async update(id, content) {
        if (id === undefined || content === undefined || content.length === 0)
            return { kind: 'error', text: 'Usage: /memory update <id> <content>' };
        try {
            const record = await this.memory.update(id, { content });
            return { kind: 'success', text: `Updated ${record.id}.` };
        }
        catch (error) {
            return { kind: 'error', text: error instanceof Error ? error.message : String(error) };
        }
    }
    async backup(path) {
        if (path === undefined || path.length === 0)
            return { kind: 'error', text: 'Usage: /memory backup <path>' };
        try {
            const result = await this.memory.backup(path);
            return { kind: 'success', text: `Backup created at ${result.path} (${result.records} records).` };
        }
        catch (error) {
            return { kind: 'error', text: error instanceof Error ? error.message : String(error) };
        }
    }
    async repair() {
        const result = await this.memory.repair();
        return { kind: result.ok ? 'success' : 'error', text: `SQLite integrity: ${result.integrity}.` };
    }
    async set(name, value) {
        if (!['autoCapture', 'autoCurate', 'autoInject'].includes(name ?? '') || !['on', 'off'].includes(value ?? '')) {
            return { kind: 'error', text: 'Usage: /memory set <autoCapture|autoCurate|autoInject> <on|off>' };
        }
        await this.memory.updateSettings({ [name]: value === 'on' });
        return { kind: 'success', text: `${name} is now ${value}.` };
    }
}
export function formatRecords(records) {
    return records.map(record => `${record.id} [${record.scope}/${record.type}/${record.status}] ${record.content}`).join('\n');
}
export function usage() {
    return '/memory list [scope]\n/memory search <query>\n/memory show <id>\n/memory explain <id>\n/memory update <id> <content>\n/memory forget <id>\n/memory set <autoCapture|autoCurate|autoInject> <on|off>\n/memory backup <path>\n/memory repair\n/memory status';
}
export function registerMemoryCommand(ctx, memory) {
    ctx.commands.register({
        name: 'memory',
        description: 'Inspect and manage long-term memory',
        input: { hint: 'list | search <query> | status | help' },
        recordInput: false,
        handler: invocation => {
            if (invocation.agent.session.header.parentSession !== undefined) {
                return { kind: 'error', text: 'Memory administration requires a root session.' };
            }
            return new MemoryCommandHandler(memory).execute(invocation.rawInput);
        },
    });
    return true;
}
//# sourceMappingURL=commands.js.map