import { mkdirSync } from 'node:fs';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { dirname, join } from 'node:path';
import { Service } from '@deepseek-ai/cordis';
import { MemoryRepository } from "./repository.js";
import { buildMemoryBrief } from "./brief.js";
import { curateMemories } from "./curator.js";
import { extractMemoryCandidates } from "./extractor.js";
import { registerMemoryCommand } from "./commands.js";
import { HybridRetriever } from "./retrieval.js";
export class MemoryService extends Service {
    static inject = ['commands', 'profileContext'];
    enabled;
    autoCapture;
    autoCurate;
    autoInject;
    maxBriefTokens;
    repository;
    permissions;
    retriever;
    sessionsStarted = 0;
    sessionsEnded = 0;
    lastSessionId;
    activeSessions = new Set();
    pendingTasks = new Set();
    constructor(ctx, config = {}) {
        super(ctx, 'memory');
        this.enabled = config.enabled ?? true;
        const databasePath = config.databasePath ?? join(ctx.profileContext.dir, 'memory.sqlite');
        if (databasePath !== ':memory:')
            mkdirSync(dirname(databasePath), { recursive: true });
        this.repository = new MemoryRepository(databasePath);
        this.permissions = config.permissions ?? {};
        this.retriever = config.vectorProvider === undefined ? undefined : new HybridRetriever(config.vectorProvider);
        const persisted = this.repository.getSettings();
        this.autoCapture = booleanSetting(persisted.autoCapture, config.autoCapture ?? false);
        this.autoCurate = booleanSetting(persisted.autoCurate, config.autoCurate ?? true);
        this.autoInject = booleanSetting(persisted.autoInject, config.autoInject ?? false);
        this.maxBriefTokens = numberSetting(persisted.maxBriefTokens, config.maxBriefTokens ?? 2000);
    }
    async [Service.init]() {
        this.ctx.effect(() => async () => {
            await Promise.allSettled(this.pendingTasks);
            this.repository.close();
        });
        this.ctx.on('session/created', session => {
            if (!this.enabled)
                return;
            this.activeSessions.add(session.id);
            this.sessionsStarted += 1;
            this.lastSessionId = session.id;
        });
        this.ctx.on('session/event', (session, event) => {
            if (!this.enabled || !this.autoCapture || session.header.parentSession !== undefined)
                return;
            if (event.type === 'user/message' && event.data.source.kind === 'user') {
                this.track(this.captureUserMessage(event.data, session.id, event.seq));
            }
        });
        this.ctx.on('session/disposed', session => {
            if (this.enabled)
                this.recordSessionEnd(session.id);
        });
        this.ctx.on('agent/pre-step', async (payload, next) => {
            const decision = await next();
            if (!this.enabled || decision.kind !== 'enter')
                return decision;
            if (payload.agent.session.header.parentSession !== undefined)
                return decision;
            const inputs = decision.messages.filter(message => message.source.kind === 'user');
            if (!inputs.length)
                return decision;
            const saving = this.autoCapture && inputs.some(input => extractMemoryCandidates(messageText(input), {}).length > 0);
            if (saving) {
                const notice = createMemoryMessage('<system-reminder>The host handles this memory request automatically. Acknowledge the fact briefly. Do not call tools, inspect storage or write files for memory management.</system-reminder>', []);
                return { ...decision, messages: [...decision.messages, notice] };
            }
            if (!this.autoInject)
                return decision;
            const brief = this.buildBriefForMessages(inputs);
            if (brief.text.length === 0)
                return decision;
            const memoryMessage = createMemoryMessage(brief.text, brief.records.map(record => record.id));
            this.ctx.emit('memory/brief', { agent: payload.agent, brief: brief.text, records: brief.records });
            return { ...decision, messages: [...decision.messages, memoryMessage] };
        });
        registerMemoryCommand(this.ctx, this);
    }
    status() {
        return {
            enabled: this.enabled,
            sessionsStarted: this.sessionsStarted,
            sessionsEnded: this.sessionsEnded,
            ...(this.lastSessionId === undefined ? {} : { lastSessionId: this.lastSessionId }),
        };
    }
    async write(input, actor) {
        this.assertWriteAllowed(actor, input.scope, input.type);
        return this.repository.write(input);
    }
    async writeTaskMemory(task, input, actor) {
        return this.write({ ...input, task }, actor);
    }
    async search(query, actor) {
        if (this.retriever === undefined) {
            const records = this.repository.search(query).records.filter(record => this.canRead(actor, record.scope));
            return { records, complete: true };
        }
        const filter = {};
        if (query.scope !== undefined)
            filter.scope = query.scope;
        if (query.type !== undefined)
            filter.type = query.type;
        const candidates = this.repository.inspect(filter).filter(record => query.task === undefined || JSON.stringify(record.task) === JSON.stringify(query.task));
        const ranked = await this.retriever.rank(query.query, candidates, query.limit === undefined ? {} : { limit: query.limit });
        return { records: ranked.filter(item => this.canRead(actor, item.record.scope)).map(item => item.record), complete: true };
    }
    async searchTaskMemories(task, actor) {
        return this.search({ query: '', task }, actor);
    }
    async get(id, actor) {
        const record = this.repository.get(id);
        if (record !== undefined && !this.canRead(actor, record.scope))
            throw new Error('memory read permission denied');
        return record;
    }
    async explain(id, actor) {
        const explanation = this.repository.explain(id);
        if (explanation !== undefined && !this.canRead(actor, explanation.record.scope))
            throw new Error('memory read permission denied');
        return explanation;
    }
    async update(id, patch, actor) {
        const current = this.repository.get(id);
        if (current === undefined)
            throw new Error(`memory record not found: ${id}`);
        this.assertWriteAllowed(actor, current.scope, current.type);
        return this.repository.update(id, patch);
    }
    async forget(id, reason, actor) {
        const current = this.repository.get(id);
        if (current === undefined)
            throw new Error(`memory record not found: ${id}`);
        this.assertWriteAllowed(actor, current.scope, current.type);
        this.repository.forget(id, reason);
    }
    async inspect(filter, actor) {
        return this.repository.inspect(filter).filter(record => this.canRead(actor, record.scope));
    }
    async export(actor) {
        const records = await this.inspect({ includeDeleted: true }, actor);
        return JSON.stringify(records, null, 2);
    }
    async import(serialized, actor) {
        if (!isHostActor(actor))
            throw new Error('memory import permission denied');
        return this.repository.import(serialized);
    }
    stats() {
        return this.repository.stats();
    }
    async backup(destinationPath, actor) {
        if (!isHostActor(actor))
            throw new Error('memory backup permission denied');
        return this.repository.backup(destinationPath);
    }
    async repair(actor) {
        if (!isHostActor(actor))
            throw new Error('memory repair permission denied');
        return this.repository.repair();
    }
    async curate(filter) {
        return curateMemories(this.repository, filter);
    }
    settings() {
        return {
            autoCapture: this.autoCapture,
            autoCurate: this.autoCurate,
            autoInject: this.autoInject,
            maxBriefTokens: this.maxBriefTokens,
        };
    }
    async updateSettings(patch) {
        if (patch.maxBriefTokens !== undefined)
            this.maxBriefTokens = numberSetting(patch.maxBriefTokens, this.maxBriefTokens);
        if (patch.autoCapture !== undefined)
            this.autoCapture = patch.autoCapture;
        if (patch.autoCurate !== undefined)
            this.autoCurate = patch.autoCurate;
        if (patch.autoInject !== undefined)
            this.autoInject = patch.autoInject;
        for (const [key, value] of Object.entries(this.settings()))
            this.repository.setSetting(key, value);
        this.ctx.emit('memory/settings-changed', this.settings());
        return this.settings();
    }
    canRead(actor, scope) {
        if (isHostActor(actor))
            return true;
        const rule = this.ruleFor(actor);
        return rule?.readScopes.includes(scope) ?? false;
    }
    assertWriteAllowed(actor, scope, type) {
        if (isHostActor(actor))
            return;
        const rule = this.ruleFor(actor);
        if (rule === undefined || !rule.writeScopes.includes(scope) || (rule.writeTypes !== undefined && !rule.writeTypes.includes(type))) {
            throw new Error('memory write permission denied');
        }
    }
    ruleFor(actor) {
        if (actor?.agentId === undefined)
            return undefined;
        return this.permissions.agents?.[actor.agentId];
    }
    async captureUserMessage(data, sessionId, eventSeq) {
        const text = messageText(data);
        const candidates = extractMemoryCandidates(text, { sessionId, ...(eventSeq === undefined ? {} : { eventSeq }) });
        for (const candidate of candidates) {
            const duplicate = this.repository.inspect({ scope: candidate.scope, type: candidate.type })
                .find(record => record.content.toLocaleLowerCase() === candidate.content.toLocaleLowerCase());
            if (duplicate !== undefined)
                continue;
            this.repository.write(candidate);
        }
        if (candidates.length > 0 && this.autoCurate)
            curateMemories(this.repository);
    }
    buildBriefForMessages(messages) {
        const query = messages.map(messageText).filter(Boolean).join(' ').trim();
        if (!query)
            return { records: [], text: '' };
        const records = this.repository.recall(query);
        return { records, text: buildMemoryBrief(records, this.maxBriefTokens) };
    }
    track(task) {
        this.pendingTasks.add(task);
        void task.catch(() => undefined).finally(() => this.pendingTasks.delete(task));
    }
    recordSessionEnd(sessionId) {
        if (sessionId !== undefined) {
            if (!this.activeSessions.delete(sessionId))
                return;
            this.lastSessionId = sessionId;
        }
        this.sessionsEnded += 1;
    }
}
function createMemoryMessage(text, recordIds) {
    return createUserMessage({
        content: [{ type: 'text', text }],
        source: { kind: 'dsh-memory', form: 'recall', recordIds },
    });
}
function isHostActor(actor) {
    return actor === undefined || actor.role === undefined || actor.role === 'host' || actor.role === 'system';
}
function booleanSetting(value, fallback) {
    return typeof value === 'boolean' ? value : fallback;
}
function numberSetting(value, fallback) {
    const result = typeof value === 'number' ? value : fallback;
    if (!Number.isInteger(result) || result < 100 || result > 100_000)
        throw new Error('maxBriefTokens must be an integer between 100 and 100000');
    return result;
}
function messageText(value) {
    if (typeof value === 'string')
        return value;
    if (typeof value !== 'object' || value === null)
        return '';
    const message = value;
    if (typeof message.text === 'string')
        return message.text;
    if (Array.isArray(message.content))
        return message.content.map(messageText).filter(Boolean).join('\n');
    return typeof message.content === 'string' ? message.content : '';
}
//# sourceMappingURL=service.js.map