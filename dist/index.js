import { mkdirSync } from "node:fs";
import { createUserMessage } from "@deepseek-ai/dsh-llm";
import { dirname, join } from "node:path";
import { Service } from "@deepseek-ai/cordis";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
//#region lib/types/repository.js
const MEMORY_TYPES = new Set([
	"preference",
	"fact",
	"decision",
	"procedure",
	"episode",
	"artifact",
	"warning"
]);
const MEMORY_SCOPES = new Set([
	"user",
	"organization",
	"project",
	"worktree",
	"session",
	"task"
]);
const MEMORY_STATUSES = new Set([
	"active",
	"pending",
	"superseded",
	"archived",
	"deleted"
]);
const MEMORY_SENSITIVITIES = new Set([
	"public",
	"internal",
	"sensitive"
]);
var MemoryRepository = class {
	db;
	constructor(databasePath = ":memory:") {
		this.db = new DatabaseSync(databasePath);
		this.db.exec(databasePath === ":memory:" ? "PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY;" : "PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY;");
		this.db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS memory_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS memory_records (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        scope TEXT NOT NULL,
        content TEXT NOT NULL,
        status TEXT NOT NULL,
        confidence REAL NOT NULL,
        sensitivity TEXT NOT NULL,
        source_json TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        expires_at TEXT,
        supersedes_json TEXT NOT NULL,
        task_ref_json TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_memory_records_scope_status
        ON memory_records(scope, status);
      CREATE INDEX IF NOT EXISTS idx_memory_records_updated_at
        ON memory_records(updated_at DESC);
      INSERT OR IGNORE INTO schema_migrations(version, applied_at)
        VALUES (1, '${(/* @__PURE__ */ new Date()).toISOString()}');
    `);
		try {
			this.db.exec("ALTER TABLE memory_records ADD COLUMN task_ref_json TEXT");
		} catch {}
	}
	write(input) {
		const now = (/* @__PURE__ */ new Date()).toISOString();
		const record = {
			id: `mem-${randomUUID()}`,
			type: input.type,
			scope: input.scope,
			content: requireNonEmpty(input.content, "content"),
			status: "active",
			confidence: normalizeConfidence(input.confidence),
			sensitivity: input.sensitivity ?? "internal",
			source: input.source ?? {},
			tags: normalizeTags(input.tags),
			createdAt: now,
			updatedAt: now,
			...input.expiresAt === void 0 ? {} : { expiresAt: input.expiresAt },
			...input.supersedes === void 0 ? {} : { supersedes: [...input.supersedes] },
			...input.task === void 0 ? {} : { task: { ...input.task } }
		};
		validateRecord(record);
		this.insert(record);
		return record;
	}
	get(id) {
		const row = this.db.prepare("SELECT * FROM memory_records WHERE id = ?").get(id);
		return row === void 0 ? void 0 : rowToRecord(row);
	}
	explain(id) {
		const record = this.get(id);
		if (record === void 0) return void 0;
		const related = (record.supersedes ?? []).map((relatedId) => this.get(relatedId)).filter((item) => item !== void 0);
		return {
			record,
			source: record.source,
			related
		};
	}
	search(query) {
		const text = query.query.trim().toLowerCase();
		const limit = normalizeLimit(query.limit);
		const clauses = ["status != 'deleted'", "(expires_at IS NULL OR expires_at > ?)"];
		const params = [(/* @__PURE__ */ new Date()).toISOString()];
		if (text.length > 0) {
			const tokens = text.split(/\s+/u).map((token) => token.replace(/^[^\p{L}\p{N}_-]+|[^\p{L}\p{N}_-]+$/gu, "")).filter((token) => token.length > 0);
			if (tokens.length === 0) return {
				records: [],
				complete: true
			};
			const patterns = tokens.slice(0, 64).map(() => "(LOWER(content) LIKE ? ESCAPE '\\' OR LOWER(tags_json) LIKE ? ESCAPE '\\')");
			clauses.push(`(${patterns.join(" OR ")})`);
			for (const token of tokens.slice(0, 64)) {
				const pattern = `%${escapeLike(token)}%`;
				params.push(pattern, pattern);
			}
		}
		if (query.scope !== void 0) {
			clauses.push("scope = ?");
			params.push(query.scope);
		}
		if (query.type !== void 0) {
			clauses.push("type = ?");
			params.push(query.type);
		}
		if (query.task !== void 0) {
			clauses.push("task_ref_json = ?");
			params.push(JSON.stringify(query.task));
		}
		const sql = `SELECT * FROM memory_records WHERE ${clauses.join(" AND ")} ORDER BY updated_at DESC LIMIT ?`;
		params.push(limit);
		return {
			records: this.db.prepare(sql).all(...params).map(rowToRecord),
			complete: true
		};
	}
	update(id, patch) {
		const current = this.get(id);
		if (current === void 0) throw new Error(`memory record not found: ${id}`);
		const updated = {
			...current,
			...patch.content === void 0 ? {} : { content: requireNonEmpty(patch.content, "content") },
			...patch.confidence === void 0 ? {} : { confidence: normalizeConfidence(patch.confidence) },
			...patch.sensitivity === void 0 ? {} : { sensitivity: patch.sensitivity },
			...patch.tags === void 0 ? {} : { tags: normalizeTags(patch.tags) },
			...patch.status === void 0 ? {} : { status: patch.status },
			...patch.expiresAt === void 0 || patch.expiresAt === null ? {} : { expiresAt: patch.expiresAt },
			...patch.supersedes === void 0 ? {} : { supersedes: [...patch.supersedes] },
			...patch.task == null ? {} : { task: { ...patch.task } },
			updatedAt: (/* @__PURE__ */ new Date()).toISOString()
		};
		if (patch.expiresAt === null) delete updated.expiresAt;
		if (patch.task === null) delete updated.task;
		validateRecord(updated);
		this.db.prepare(`
      UPDATE memory_records SET content = ?, status = ?, confidence = ?, sensitivity = ?,
        tags_json = ?, updated_at = ?, expires_at = ?, supersedes_json = ?, task_ref_json = ? WHERE id = ?
    `).run(updated.content, updated.status, updated.confidence, updated.sensitivity, JSON.stringify(updated.tags), updated.updatedAt, updated.expiresAt ?? null, JSON.stringify(updated.supersedes ?? []), updated.task === void 0 ? null : JSON.stringify(updated.task), updated.id);
		return updated;
	}
	forget(id, _reason) {
		this.update(id, { status: "deleted" });
	}
	inspect(filter = {}) {
		const clauses = [];
		const params = [];
		if (!filter.includeDeleted) clauses.push("status != 'deleted'");
		if (filter.scope !== void 0) {
			clauses.push("scope = ?");
			params.push(filter.scope);
		}
		if (filter.type !== void 0) {
			clauses.push("type = ?");
			params.push(filter.type);
		}
		if (filter.status !== void 0) {
			clauses.push("status = ?");
			params.push(filter.status);
		}
		const where = clauses.length === 0 ? "" : ` WHERE ${clauses.join(" AND ")}`;
		return this.db.prepare(`SELECT * FROM memory_records${where} ORDER BY updated_at DESC`).all(...params).map(rowToRecord);
	}
	export() {
		return JSON.stringify(this.inspect({ includeDeleted: true }), null, 2);
	}
	import(serialized) {
		let parsed;
		try {
			parsed = JSON.parse(serialized);
		} catch {
			throw new Error("invalid memory export JSON");
		}
		if (!Array.isArray(parsed)) throw new Error("invalid memory export: expected an array");
		let imported = 0;
		let skipped = 0;
		const insert = this.db.prepare(`
      INSERT INTO memory_records
      (id, type, scope, content, status, confidence, sensitivity, source_json, tags_json,
       created_at, updated_at, expires_at, supersedes_json, task_ref_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
		this.db.exec("BEGIN");
		try {
			for (const value of parsed) {
				const record = validateRecord(value);
				if (this.get(record.id) !== void 0) {
					skipped += 1;
					continue;
				}
				insert.run(...recordParams(record));
				imported += 1;
			}
			this.db.exec("COMMIT");
		} catch (error) {
			this.db.exec("ROLLBACK");
			throw error;
		}
		return {
			imported,
			skipped
		};
	}
	stats() {
		return {
			total: Number(this.db.prepare("SELECT COUNT(*) AS count FROM memory_records").get().count),
			active: Number(this.db.prepare("SELECT COUNT(*) AS count FROM memory_records WHERE status = 'active'").get().count),
			pageCount: Number(this.db.prepare("PRAGMA page_count").get().page_count),
			pageSize: Number(this.db.prepare("PRAGMA page_size").get().page_size)
		};
	}
	backup(destinationPath) {
		mkdirSync(dirname(destinationPath), { recursive: true });
		const records = this.db.prepare("SELECT COUNT(*) AS count FROM memory_records").get().count;
		this.db.exec(`VACUUM INTO '${escapeSqlLiteral(destinationPath)}'`);
		return {
			path: destinationPath,
			records
		};
	}
	repair() {
		const integrity = this.db.prepare("PRAGMA integrity_check").get().integrity_check ?? "unknown";
		if (integrity === "ok") this.db.exec("REINDEX");
		return {
			ok: integrity === "ok",
			integrity
		};
	}
	getSettings() {
		const rows = this.db.prepare("SELECT key, value_json FROM memory_settings").all();
		return Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value_json)]));
	}
	setSetting(key, value) {
		this.db.prepare(`
      INSERT INTO memory_settings(key, value_json) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
    `).run(key, JSON.stringify(value));
	}
	close() {
		this.db.close();
	}
	insert(record) {
		this.db.prepare(`
      INSERT INTO memory_records
      (id, type, scope, content, status, confidence, sensitivity, source_json, tags_json,
       created_at, updated_at, expires_at, supersedes_json, task_ref_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(...recordParams(record));
	}
};
function recordParams(record) {
	return [
		record.id,
		record.type,
		record.scope,
		record.content,
		record.status,
		record.confidence,
		record.sensitivity,
		JSON.stringify(record.source),
		JSON.stringify(record.tags),
		record.createdAt,
		record.updatedAt,
		record.expiresAt ?? null,
		JSON.stringify(record.supersedes ?? []),
		record.task === void 0 ? null : JSON.stringify(record.task)
	];
}
function rowToRecord(row) {
	return {
		id: row.id,
		type: row.type,
		scope: row.scope,
		content: row.content,
		status: row.status,
		confidence: row.confidence,
		sensitivity: row.sensitivity,
		source: JSON.parse(row.source_json),
		tags: JSON.parse(row.tags_json),
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		...row.expires_at === null ? {} : { expiresAt: row.expires_at },
		...JSON.parse(row.supersedes_json).length === 0 ? {} : { supersedes: JSON.parse(row.supersedes_json) },
		...row.task_ref_json === null ? {} : { task: JSON.parse(row.task_ref_json) }
	};
}
function validateRecord(value) {
	if (typeof value !== "object" || value === null) throw new Error("invalid memory record");
	const record = value;
	if (typeof record.id !== "string" || record.id.length === 0 || !MEMORY_TYPES.has(record.type) || !MEMORY_SCOPES.has(record.scope) || typeof record.content !== "string" || record.content.length === 0 || !MEMORY_STATUSES.has(record.status) || typeof record.confidence !== "number" || record.confidence < 0 || record.confidence > 1 || !MEMORY_SENSITIVITIES.has(record.sensitivity) || typeof record.source !== "object" || record.source === null || !Array.isArray(record.tags) || typeof record.createdAt !== "string" || typeof record.updatedAt !== "string") throw new Error("invalid memory record");
	return record;
}
function requireNonEmpty(value, field) {
	if (typeof value !== "string" || value.trim().length === 0) throw new Error(`${field} must be non-empty`);
	return value.trim();
}
function normalizeConfidence(value) {
	const result = value ?? .8;
	if (!Number.isFinite(result) || result < 0 || result > 1) throw new Error("confidence must be between 0 and 1");
	return result;
}
function normalizeTags(tags) {
	if (tags === void 0) return [];
	return [...new Set(tags.map((tag) => requireNonEmpty(tag, "tag")))];
}
function normalizeLimit(value) {
	if (value === void 0) return 20;
	if (!Number.isInteger(value) || value < 1 || value > 100) throw new Error("limit must be an integer between 1 and 100");
	return value;
}
function escapeSqlLiteral(value) {
	return value.replaceAll("'", "''");
}
function escapeLike(value) {
	return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}
//#endregion
//#region lib/types/brief.js
function buildMemoryBrief(records, maxTokens = 2e3) {
	if (records.length === 0 || maxTokens <= 0) return "";
	const header = "<system-reminder>\nMemory:\n";
	const footer = "</system-reminder>";
	const budget = Math.max(0, maxTokens * 4 - 26 - 18);
	let body = "";
	for (const record of records) {
		const line = `[${record.id}] (${record.scope}/${record.type}) ${record.content}\n`;
		if (body.length + line.length > budget) {
			const remaining = budget - body.length;
			if (remaining > 8) body += `${line.slice(0, remaining - 1)}\n`;
			break;
		}
		body += line;
	}
	return body.length === 0 ? "" : `${header}${body}${footer}`;
}
//#endregion
//#region lib/types/curator.js
function normalizeMemoryContent(content) {
	return content.trim().replace(/\s+/gu, " ").toLocaleLowerCase();
}
function curateMemories(repository, filter) {
	const records = repository.inspect({
		...filter,
		includeDeleted: false
	});
	const kept = /* @__PURE__ */ new Map();
	let duplicatesResolved = 0;
	for (const record of records) {
		const key = `${record.scope}|${record.type}|${normalizeMemoryContent(record.content)}`;
		const existing = kept.get(key);
		if (existing === void 0) {
			kept.set(key, record);
			continue;
		}
		const patch = {
			status: "superseded",
			supersedes: [existing.id]
		};
		repository.update(record.id, patch);
		duplicatesResolved += 1;
	}
	return {
		scanned: records.length,
		duplicatesResolved
	};
}
//#endregion
//#region lib/types/extractor.js
const SENSITIVE = /(?:sk-[a-z0-9_-]{8,}|(?:api[_-]?key|token|password|secret|private[_-]?key)\s*[:=]\s*\S+)/i;
function extractMemoryCandidates(text, source) {
	const normalized = text.trim();
	if (normalized.length === 0 || SENSITIVE.test(normalized)) return [];
	for (const pattern of [
		{
			regex: /^(?:请)?记住[：:，,\s]+(.+?)[。.!！]?$/i,
			kind: "remember"
		},
		{
			regex: /^remember(?: that)?[：:，,\s]+(.+?)[。.!！]?$/i,
			kind: "remember"
		},
		{
			regex: /^以后(?:都|请)?(?:使用|用|采用|遵循)[：:，,\s]*(.+?)[。.!！]?$/i,
			kind: "always"
		},
		{
			regex: /^from now on[,:\s]+(.+?)[。.!！]?$/i,
			kind: "always"
		},
		{
			regex: /^(?:项目|仓库)(?:决定|约定)(?:是|为)?[：:，,\s]*(.+?)[。.!！]?$/i,
			kind: "decision"
		},
		{
			regex: /^project decision(?: is)?[：:，,\s]+(.+?)[。.!！]?$/i,
			kind: "decision"
		}
	]) {
		const match = normalized.match(pattern.regex);
		if (match?.[1] === void 0) continue;
		const content = cleanContent(match[1]);
		if (content.length === 0 || SENSITIVE.test(content)) return [];
		return [{
			type: inferType(pattern.kind, content),
			scope: inferScope(pattern.kind, content),
			content,
			confidence: .95,
			sensitivity: "internal",
			source,
			tags: ["auto-captured"]
		}];
	}
	return [];
}
function inferType(kind, content) {
	if (kind === "decision" || /项目|仓库|代码|测试|部署|project|repository|code|test|deploy/i.test(content)) return "decision";
	if (kind === "always") return "procedure";
	return /我喜欢|我偏好|我希望|i prefer|i like|my preference/i.test(content) ? "preference" : "fact";
}
function inferScope(kind, content) {
	if (kind === "decision" || /项目|仓库|代码|测试|部署|project|repository|code|test|deploy/i.test(content)) return "project";
	return "user";
}
function cleanContent(value) {
	return value.trim().replace(/[。.!！]+$/u, "").trim();
}
//#endregion
//#region lib/types/commands.js
var MemoryCommandHandler = class {
	memory;
	constructor(memory) {
		this.memory = memory;
	}
	async execute(rawInput) {
		const input = rawInput.trim();
		if (input.length === 0 || input === "help") return {
			kind: "success",
			text: usage()
		};
		const [command, ...args] = input.split(/\s+/u);
		switch (command) {
			case "list": return this.list(args[0]);
			case "search": return this.search(args.join(" "));
			case "show": return this.show(args[0]);
			case "explain": return this.explain(args[0]);
			case "forget": return this.forget(args[0]);
			case "update": return this.update(args[0], args.slice(1).join(" "));
			case "set": return this.set(args[0], args[1]);
			case "backup": return this.backup(args[0]);
			case "repair": return this.repair();
			case "status": return {
				kind: "success",
				text: JSON.stringify({
					...this.memory.status(),
					...this.memory.settings(),
					storage: this.memory.stats()
				}, null, 2)
			};
			default: return {
				kind: "error",
				text: `Unknown /memory command: ${command}\n${usage()}`
			};
		}
	}
	async list(scope) {
		return {
			kind: "success",
			text: formatRecords(await this.memory.inspect(scope === void 0 ? void 0 : { scope })) || "No memories."
		};
	}
	async search(query) {
		if (query.length === 0) return {
			kind: "error",
			text: "Usage: /memory search <query>"
		};
		const records = (await this.memory.search({ query })).records;
		return {
			kind: "success",
			text: formatRecords(records) || "No matching memories."
		};
	}
	async show(id) {
		if (id === void 0) return {
			kind: "error",
			text: "Usage: /memory show <id>"
		};
		const record = await this.memory.get(id);
		return record === void 0 ? {
			kind: "error",
			text: `Memory not found: ${id}`
		} : {
			kind: "success",
			text: JSON.stringify(record, null, 2)
		};
	}
	async explain(id) {
		if (id === void 0) return {
			kind: "error",
			text: "Usage: /memory explain <id>"
		};
		const explanation = await this.memory.explain(id);
		return explanation === void 0 ? {
			kind: "error",
			text: `Memory not found: ${id}`
		} : {
			kind: "success",
			text: JSON.stringify(explanation, null, 2)
		};
	}
	async forget(id) {
		if (id === void 0) return {
			kind: "error",
			text: "Usage: /memory forget <id>"
		};
		if (await this.memory.get(id) === void 0) return {
			kind: "error",
			text: `Memory not found: ${id}`
		};
		await this.memory.forget(id, "slash command");
		return {
			kind: "success",
			text: `Forgot ${id}.`
		};
	}
	async update(id, content) {
		if (id === void 0 || content === void 0 || content.length === 0) return {
			kind: "error",
			text: "Usage: /memory update <id> <content>"
		};
		try {
			return {
				kind: "success",
				text: `Updated ${(await this.memory.update(id, { content })).id}.`
			};
		} catch (error) {
			return {
				kind: "error",
				text: error instanceof Error ? error.message : String(error)
			};
		}
	}
	async backup(path) {
		if (path === void 0 || path.length === 0) return {
			kind: "error",
			text: "Usage: /memory backup <path>"
		};
		try {
			const result = await this.memory.backup(path);
			return {
				kind: "success",
				text: `Backup created at ${result.path} (${result.records} records).`
			};
		} catch (error) {
			return {
				kind: "error",
				text: error instanceof Error ? error.message : String(error)
			};
		}
	}
	async repair() {
		const result = await this.memory.repair();
		return {
			kind: result.ok ? "success" : "error",
			text: `SQLite integrity: ${result.integrity}.`
		};
	}
	async set(name, value) {
		if (![
			"autoCapture",
			"autoCurate",
			"autoInject"
		].includes(name ?? "") || !["on", "off"].includes(value ?? "")) return {
			kind: "error",
			text: "Usage: /memory set <autoCapture|autoCurate|autoInject> <on|off>"
		};
		await this.memory.updateSettings({ [name]: value === "on" });
		return {
			kind: "success",
			text: `${name} is now ${value}.`
		};
	}
};
function formatRecords(records) {
	return records.map((record) => `${record.id} [${record.scope}/${record.type}/${record.status}] ${record.content}`).join("\n");
}
function usage() {
	return "/memory list [scope]\n/memory search <query>\n/memory show <id>\n/memory explain <id>\n/memory update <id> <content>\n/memory forget <id>\n/memory set <autoCapture|autoCurate|autoInject> <on|off>\n/memory backup <path>\n/memory repair\n/memory status";
}
function registerMemoryCommand(ctx, memory) {
	ctx.commands.register({
		name: "memory",
		description: "Inspect and manage long-term memory",
		input: { hint: "list | search <query> | status | help" },
		recordInput: false,
		handler: (invocation) => {
			if (invocation.agent.session.header.parentSession !== void 0) return {
				kind: "error",
				text: "Memory administration requires a root session."
			};
			return new MemoryCommandHandler(memory).execute(invocation.rawInput);
		}
	});
	return true;
}
//#endregion
//#region lib/types/retrieval.js
var HybridRetriever = class {
	vectorProvider;
	constructor(vectorProvider) {
		this.vectorProvider = vectorProvider;
	}
	async rank(query, records, options = {}) {
		const limit = options.limit ?? 8;
		const queryTokens = tokenize(query);
		const queryVector = this.vectorProvider === void 0 ? void 0 : await this.vectorProvider.embed(query);
		return (await Promise.all(records.map(async (record) => {
			const lexicalScore = lexicalMatch(queryTokens, tokenize(`${record.content} ${record.tags.join(" ")}`));
			const vectorScore = queryVector === void 0 ? 0 : cosine(queryVector, await this.vectorProvider.embed(record.content));
			return {
				record,
				score: this.vectorProvider === void 0 ? lexicalScore : lexicalScore * .45 + vectorScore * .55,
				lexicalScore,
				vectorScore
			};
		}))).filter((item) => item.score > 0 || query.trim().length === 0).sort((a, b) => b.score - a.score).slice(0, limit);
	}
};
function tokenize(text) {
	return text.toLocaleLowerCase().split(/\s+/u).map((token) => token.replace(/[^\p{L}\p{N}_-]/gu, "")).filter(Boolean);
}
function lexicalMatch(query, content) {
	if (query.length === 0) return .1;
	return query.filter((token) => content.some((item) => item.includes(token))).length / query.length;
}
function cosine(left, right) {
	if (left.length === 0 || left.length !== right.length) return 0;
	let dot = 0;
	let leftNorm = 0;
	let rightNorm = 0;
	for (let index = 0; index < left.length; index += 1) {
		const a = left[index] ?? 0;
		const b = right[index] ?? 0;
		dot += a * b;
		leftNorm += a * a;
		rightNorm += b * b;
	}
	if (leftNorm === 0 || rightNorm === 0) return 0;
	return dot / Math.sqrt(leftNorm * rightNorm);
}
//#endregion
//#region lib/types/service.js
var MemoryService = class extends Service {
	static inject = ["commands", "profileContext"];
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
	activeSessions = /* @__PURE__ */ new Set();
	pendingTasks = /* @__PURE__ */ new Set();
	constructor(ctx, config = {}) {
		super(ctx, "memory");
		this.enabled = config.enabled ?? true;
		const databasePath = config.databasePath ?? join(ctx.profileContext.dir, "memory.sqlite");
		if (databasePath !== ":memory:") mkdirSync(dirname(databasePath), { recursive: true });
		this.repository = new MemoryRepository(databasePath);
		this.permissions = config.permissions ?? {};
		this.retriever = config.vectorProvider === void 0 ? void 0 : new HybridRetriever(config.vectorProvider);
		const persisted = this.repository.getSettings();
		this.autoCapture = booleanSetting(persisted.autoCapture, config.autoCapture ?? false);
		this.autoCurate = booleanSetting(persisted.autoCurate, config.autoCurate ?? true);
		this.autoInject = booleanSetting(persisted.autoInject, config.autoInject ?? false);
		this.maxBriefTokens = numberSetting(persisted.maxBriefTokens, config.maxBriefTokens ?? 2e3);
	}
	async [Service.init]() {
		this.ctx.effect(() => async () => {
			await Promise.allSettled(this.pendingTasks);
			this.repository.close();
		});
		this.ctx.on("session/created", (session) => {
			if (!this.enabled) return;
			this.activeSessions.add(session.id);
			this.sessionsStarted += 1;
			this.lastSessionId = session.id;
		});
		this.ctx.on("session/event", (session, event) => {
			if (!this.enabled || !this.autoCapture || session.header.parentSession !== void 0) return;
			if (event.type === "user/message" && event.data.source.kind === "user") this.track(this.captureUserMessage(event.data, session.id, event.seq));
		});
		this.ctx.on("session/disposed", (session) => {
			if (this.enabled) this.recordSessionEnd(session.id);
		});
		this.ctx.on("agent/pre-step", async (payload, next) => {
			const decision = await next();
			if (!this.enabled || !this.autoInject || decision.kind !== "enter") return decision;
			if (payload.agent.session.header.parentSession !== void 0) return decision;
			const inputs = decision.messages.filter((message) => message.source.kind === "user");
			if (!inputs.length) return decision;
			const brief = this.buildBriefForMessages(inputs);
			if (brief.text.length === 0) return decision;
			const memoryMessage = createMemoryMessage(brief.text, brief.records.map((record) => record.id));
			this.ctx.emit("memory/brief", {
				agent: payload.agent,
				brief: brief.text,
				records: brief.records
			});
			return {
				...decision,
				messages: [...decision.messages, memoryMessage]
			};
		});
		registerMemoryCommand(this.ctx, this);
	}
	status() {
		return {
			enabled: this.enabled,
			sessionsStarted: this.sessionsStarted,
			sessionsEnded: this.sessionsEnded,
			...this.lastSessionId === void 0 ? {} : { lastSessionId: this.lastSessionId }
		};
	}
	async write(input, actor) {
		this.assertWriteAllowed(actor, input.scope, input.type);
		return this.repository.write(input);
	}
	async writeTaskMemory(task, input, actor) {
		return this.write({
			...input,
			task
		}, actor);
	}
	async search(query, actor) {
		if (this.retriever === void 0) return {
			records: this.repository.search(query).records.filter((record) => this.canRead(actor, record.scope)),
			complete: true
		};
		const filter = {};
		if (query.scope !== void 0) filter.scope = query.scope;
		if (query.type !== void 0) filter.type = query.type;
		const candidates = this.repository.inspect(filter).filter((record) => query.task === void 0 || JSON.stringify(record.task) === JSON.stringify(query.task));
		return {
			records: (await this.retriever.rank(query.query, candidates, query.limit === void 0 ? {} : { limit: query.limit })).filter((item) => this.canRead(actor, item.record.scope)).map((item) => item.record),
			complete: true
		};
	}
	async searchTaskMemories(task, actor) {
		return this.search({
			query: "",
			task
		}, actor);
	}
	async get(id, actor) {
		const record = this.repository.get(id);
		if (record !== void 0 && !this.canRead(actor, record.scope)) throw new Error("memory read permission denied");
		return record;
	}
	async explain(id, actor) {
		const explanation = this.repository.explain(id);
		if (explanation !== void 0 && !this.canRead(actor, explanation.record.scope)) throw new Error("memory read permission denied");
		return explanation;
	}
	async update(id, patch, actor) {
		const current = this.repository.get(id);
		if (current === void 0) throw new Error(`memory record not found: ${id}`);
		this.assertWriteAllowed(actor, current.scope, current.type);
		return this.repository.update(id, patch);
	}
	async forget(id, reason, actor) {
		const current = this.repository.get(id);
		if (current === void 0) throw new Error(`memory record not found: ${id}`);
		this.assertWriteAllowed(actor, current.scope, current.type);
		this.repository.forget(id, reason);
	}
	async inspect(filter, actor) {
		return this.repository.inspect(filter).filter((record) => this.canRead(actor, record.scope));
	}
	async export(actor) {
		const records = await this.inspect({ includeDeleted: true }, actor);
		return JSON.stringify(records, null, 2);
	}
	async import(serialized, actor) {
		if (!isHostActor(actor)) throw new Error("memory import permission denied");
		return this.repository.import(serialized);
	}
	stats() {
		return this.repository.stats();
	}
	async backup(destinationPath, actor) {
		if (!isHostActor(actor)) throw new Error("memory backup permission denied");
		return this.repository.backup(destinationPath);
	}
	async repair(actor) {
		if (!isHostActor(actor)) throw new Error("memory repair permission denied");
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
			maxBriefTokens: this.maxBriefTokens
		};
	}
	async updateSettings(patch) {
		if (patch.maxBriefTokens !== void 0) this.maxBriefTokens = numberSetting(patch.maxBriefTokens, this.maxBriefTokens);
		if (patch.autoCapture !== void 0) this.autoCapture = patch.autoCapture;
		if (patch.autoCurate !== void 0) this.autoCurate = patch.autoCurate;
		if (patch.autoInject !== void 0) this.autoInject = patch.autoInject;
		for (const [key, value] of Object.entries(this.settings())) this.repository.setSetting(key, value);
		this.ctx.emit("memory/settings-changed", this.settings());
		return this.settings();
	}
	canRead(actor, scope) {
		if (isHostActor(actor)) return true;
		return this.ruleFor(actor)?.readScopes.includes(scope) ?? false;
	}
	assertWriteAllowed(actor, scope, type) {
		if (isHostActor(actor)) return;
		const rule = this.ruleFor(actor);
		if (rule === void 0 || !rule.writeScopes.includes(scope) || rule.writeTypes !== void 0 && !rule.writeTypes.includes(type)) throw new Error("memory write permission denied");
	}
	ruleFor(actor) {
		if (actor?.agentId === void 0) return void 0;
		return this.permissions.agents?.[actor.agentId];
	}
	async captureUserMessage(data, sessionId, eventSeq) {
		const candidates = extractMemoryCandidates(messageText(data), {
			sessionId,
			...eventSeq === void 0 ? {} : { eventSeq }
		});
		for (const candidate of candidates) {
			if (this.repository.inspect({
				scope: candidate.scope,
				type: candidate.type
			}).find((record) => record.content.toLocaleLowerCase() === candidate.content.toLocaleLowerCase()) !== void 0) continue;
			this.repository.write(candidate);
		}
		if (candidates.length > 0 && this.autoCurate) curateMemories(this.repository);
	}
	buildBriefForMessages(messages) {
		const query = messages.map(messageText).filter(Boolean).join(" ").trim();
		if (!query) return {
			records: [],
			text: ""
		};
		const records = this.repository.search({
			query,
			limit: 8
		}).records;
		return {
			records,
			text: buildMemoryBrief(records, this.maxBriefTokens)
		};
	}
	track(task) {
		this.pendingTasks.add(task);
		task.catch(() => void 0).finally(() => this.pendingTasks.delete(task));
	}
	recordSessionEnd(sessionId) {
		if (sessionId !== void 0) {
			if (!this.activeSessions.delete(sessionId)) return;
			this.lastSessionId = sessionId;
		}
		this.sessionsEnded += 1;
	}
};
function createMemoryMessage(text, recordIds) {
	return createUserMessage({
		content: [{
			type: "text",
			text
		}],
		source: {
			kind: "dsh-memory",
			form: "recall",
			recordIds
		}
	});
}
function isHostActor(actor) {
	return actor === void 0 || actor.role === void 0 || actor.role === "host" || actor.role === "system";
}
function booleanSetting(value, fallback) {
	return typeof value === "boolean" ? value : fallback;
}
function numberSetting(value, fallback) {
	const result = typeof value === "number" ? value : fallback;
	if (!Number.isInteger(result) || result < 100 || result > 1e5) throw new Error("maxBriefTokens must be an integer between 100 and 100000");
	return result;
}
function messageText(value) {
	if (typeof value === "string") return value;
	if (typeof value !== "object" || value === null) return "";
	const message = value;
	if (typeof message.text === "string") return message.text;
	if (Array.isArray(message.content)) return message.content.map(messageText).filter(Boolean).join("\n");
	return typeof message.content === "string" ? message.content : "";
}
//#endregion
//#region lib/types/ui.js
var MemoryManagementController = class {
	memory;
	constructor(memory) {
		this.memory = memory;
	}
	async snapshot(filter) {
		return {
			records: await this.memory.inspect(filter),
			settings: this.memory.settings()
		};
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
		await this.memory.forget(id, "memory management UI");
	}
	async updateSettings(patch) {
		return this.memory.updateSettings(patch);
	}
};
//#endregion
//#region lib/types/ui-page.js
/** Render a dependency-free management page that a dsh client adapter can mount. */
function renderMemoryPage(snapshot) {
	const rows = snapshot.records.map((record) => `
    <tr data-memory-id="${escapeHtml(record.id)}">
      <td><code>${escapeHtml(record.id)}</code></td>
      <td>${escapeHtml(record.scope)}</td>
      <td>${escapeHtml(record.type)}</td>
      <td>${escapeHtml(record.status)}</td>
      <td>${escapeHtml(record.content)}</td>
      <td><button data-action="explain" data-id="${escapeHtml(record.id)}">来源</button></td>
      <td><button data-action="delete" data-id="${escapeHtml(record.id)}">删除</button></td>
    </tr>`).join("");
	return `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>dsh Memory</title></head>
<body>
  <main id="dsh-memory">
    <h1>Memory</h1>
    <section aria-label="memory-settings">
      <label>自动写入 <input type="checkbox" data-setting="autoCapture" ${snapshot.settings.autoCapture ? "checked" : ""}></label>
      <label>自动整理 <input type="checkbox" data-setting="autoCurate" ${snapshot.settings.autoCurate ? "checked" : ""}></label>
      <label>自动召回 <input type="checkbox" data-setting="autoInject" ${snapshot.settings.autoInject ? "checked" : ""}></label>
    </section>
    <table><thead><tr><th>ID</th><th>范围</th><th>类型</th><th>状态</th><th>内容</th><th>来源</th><th>操作</th></tr></thead>
    <tbody>${rows}</tbody></table>
  </main>
</body>
</html>`;
}
function escapeHtml(value) {
	return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;").replaceAll("'", "&#39;");
}
//#endregion
//#region lib/types/sdk.js
var MemorySdkServer = class {
	memory;
	constructor(memory) {
		this.memory = memory;
	}
	async handle(request) {
		try {
			const params = request.params ?? {};
			const actor = params.actor;
			switch (request.method) {
				case "memory.write": return this.ok(request, await this.memory.write(params.input, actor));
				case "memory.search": return this.ok(request, await this.memory.search(params.query, actor));
				case "memory.writeTask": return this.ok(request, await this.memory.writeTaskMemory(params.task, params.input, actor));
				case "memory.searchTask": return this.ok(request, await this.memory.searchTaskMemories(params.task, actor));
				case "memory.get": return this.ok(request, await this.memory.get(String(params.id), actor));
				case "memory.explain": return this.ok(request, await this.memory.explain(String(params.id), actor));
				case "memory.update": return this.ok(request, await this.memory.update(String(params.id), params.patch, actor));
				case "memory.forget": return this.ok(request, await this.memory.forget(String(params.id), String(params.reason ?? "sdk"), actor));
				case "memory.inspect": return this.ok(request, await this.memory.inspect(params.filter, actor));
				case "memory.settings": return this.ok(request, this.memory.settings());
				case "memory.updateSettings": return this.ok(request, await this.memory.updateSettings(params.patch));
				default: return {
					id: request.id,
					ok: false,
					error: {
						code: "METHOD_NOT_FOUND",
						message: `Unknown method ${request.method}`
					}
				};
			}
		} catch (error) {
			return {
				id: request.id,
				ok: false,
				error: {
					code: "REQUEST_FAILED",
					message: error instanceof Error ? error.message : String(error)
				}
			};
		}
	}
	ok(request, result) {
		return {
			id: request.id,
			ok: true,
			result
		};
	}
};
var MemorySdkClient = class {
	send;
	nextId = 1;
	constructor(send) {
		this.send = send;
	}
	async write(input, actor) {
		return this.call("memory.write", {
			input,
			actor
		});
	}
	async search(query, actor) {
		return this.call("memory.search", {
			query,
			actor
		});
	}
	async writeTaskMemory(task, input, actor) {
		return this.call("memory.writeTask", {
			task,
			input,
			actor
		});
	}
	async searchTaskMemories(task, actor) {
		return this.call("memory.searchTask", {
			task,
			actor
		});
	}
	async get(id, actor) {
		return this.call("memory.get", {
			id,
			actor
		});
	}
	async explain(id, actor) {
		return this.call("memory.explain", {
			id,
			actor
		});
	}
	async update(id, patch, actor) {
		return this.call("memory.update", {
			id,
			patch,
			actor
		});
	}
	async forget(id, reason, actor) {
		return this.call("memory.forget", {
			id,
			reason,
			actor
		});
	}
	async inspect(filter, actor) {
		return this.call("memory.inspect", {
			filter,
			actor
		});
	}
	async settings() {
		return this.call("memory.settings", {});
	}
	async updateSettings(patch) {
		return this.call("memory.updateSettings", { patch });
	}
	async call(method, params) {
		const response = await this.send({
			id: this.nextId++,
			method,
			params
		});
		if (!response.ok) throw new Error(`${response.error.code}: ${response.error.message}`);
		return response.result;
	}
};
//#endregion
//#region lib/types/index.js
var types_default = MemoryService;
//#endregion
export { HybridRetriever, MemoryCommandHandler, MemoryManagementController, MemoryRepository, MemorySdkClient, MemorySdkServer, MemoryService, buildMemoryBrief, curateMemories, types_default as default, extractMemoryCandidates, formatRecords, normalizeMemoryContent, registerMemoryCommand, renderMemoryPage, usage };
