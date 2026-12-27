import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const MEMORY_TYPES = new Set(['preference', 'fact', 'decision', 'procedure', 'episode', 'artifact', 'warning']);
const MEMORY_SCOPES = new Set(['user', 'organization', 'project', 'worktree', 'session', 'task']);
const MEMORY_STATUSES = new Set(['active', 'pending', 'superseded', 'archived', 'deleted']);
const MEMORY_SENSITIVITIES = new Set(['public', 'internal', 'sensitive']);
export class MemoryRepository {
    db;
    constructor(databasePath = ':memory:') {
        this.db = new DatabaseSync(databasePath);
        this.db.exec(databasePath === ':memory:'
            ? 'PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY;'
            : 'PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY;');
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
        VALUES (1, '${new Date().toISOString()}');
    `);
        try {
            this.db.exec('ALTER TABLE memory_records ADD COLUMN task_ref_json TEXT');
        }
        catch { /* existing database already migrated */ }
    }
    write(input) {
        const now = new Date().toISOString();
        const record = {
            id: `mem-${randomUUID()}`,
            type: input.type,
            scope: input.scope,
            content: requireNonEmpty(input.content, 'content'),
            status: 'active',
            confidence: normalizeConfidence(input.confidence),
            sensitivity: input.sensitivity ?? 'internal',
            source: input.source ?? {},
            tags: normalizeTags(input.tags),
            createdAt: now,
            updatedAt: now,
            ...(input.expiresAt === undefined ? {} : { expiresAt: input.expiresAt }),
            ...(input.supersedes === undefined ? {} : { supersedes: [...input.supersedes] }),
            ...(input.task === undefined ? {} : { task: { ...input.task } }),
        };
        validateRecord(record);
        this.insert(record);
        return record;
    }
    get(id) {
        const row = this.db.prepare('SELECT * FROM memory_records WHERE id = ?').get(id);
        return row === undefined ? undefined : rowToRecord(row);
    }
    explain(id) {
        const record = this.get(id);
        if (record === undefined)
            return undefined;
        const relatedIds = record.supersedes ?? [];
        const related = relatedIds.map(relatedId => this.get(relatedId)).filter((item) => item !== undefined);
        return { record, source: record.source, related };
    }
    /** Rank eligible matches before applying the brief limit. Keep administrative search separate. */
    recall(query) {
        const { terms, subject } = recallTerms(query);
        if (!terms.length)
            return [];
        const rows = this.db.prepare(`
      SELECT r.*, count(*) AS relevance
      FROM memory_records AS r JOIN json_each(?) AS term
        ON instr(lower(r.content), term.value) > 0
      WHERE r.status = 'active' AND (r.expires_at IS NULL OR r.expires_at > ?)
        AND (? = '' OR instr(lower(r.content), ?) > 0)
      GROUP BY r.id ORDER BY relevance DESC, r.updated_at DESC, r.id LIMIT 8
    `).all(JSON.stringify(terms), new Date().toISOString(), subject, subject);
        const best = rows[0]?.relevance ?? 0;
        return rows.filter(row => row.relevance * 2 > best).map(rowToRecord);
    }
    search(query) {
        const text = query.query.trim().toLowerCase();
        const limit = normalizeLimit(query.limit);
        const clauses = ['status != \'deleted\'', '(expires_at IS NULL OR expires_at > ?)'];
        const params = [new Date().toISOString()];
        if (text.length > 0) {
            const tokens = text.split(/\s+/u).map(token => token.replace(/^[^\p{L}\p{N}_-]+|[^\p{L}\p{N}_-]+$/gu, '')).filter(token => token.length > 0);
            if (tokens.length === 0)
                return { records: [], complete: true };
            const patterns = tokens.slice(0, 64).map(() => "(LOWER(content) LIKE ? ESCAPE '\\' OR LOWER(tags_json) LIKE ? ESCAPE '\\')");
            clauses.push(`(${patterns.join(' OR ')})`);
            for (const token of tokens.slice(0, 64)) {
                const pattern = `%${escapeLike(token)}%`;
                params.push(pattern, pattern);
            }
        }
        if (query.scope !== undefined) {
            clauses.push('scope = ?');
            params.push(query.scope);
        }
        if (query.type !== undefined) {
            clauses.push('type = ?');
            params.push(query.type);
        }
        if (query.task !== undefined) {
            clauses.push('task_ref_json = ?');
            params.push(JSON.stringify(query.task));
        }
        const sql = `SELECT * FROM memory_records WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC LIMIT ?`;
        params.push(limit);
        const rows = this.db.prepare(sql).all(...params);
        return { records: rows.map(rowToRecord), complete: true };
    }
    update(id, patch) {
        const current = this.get(id);
        if (current === undefined)
            throw new Error(`memory record not found: ${id}`);
        const updated = {
            ...current,
            ...(patch.content === undefined ? {} : { content: requireNonEmpty(patch.content, 'content') }),
            ...(patch.confidence === undefined ? {} : { confidence: normalizeConfidence(patch.confidence) }),
            ...(patch.sensitivity === undefined ? {} : { sensitivity: patch.sensitivity }),
            ...(patch.tags === undefined ? {} : { tags: normalizeTags(patch.tags) }),
            ...(patch.status === undefined ? {} : { status: patch.status }),
            ...(patch.expiresAt === undefined || patch.expiresAt === null ? {} : { expiresAt: patch.expiresAt }),
            ...(patch.supersedes === undefined ? {} : { supersedes: [...patch.supersedes] }),
            ...(patch.task == null ? {} : { task: { ...patch.task } }),
            updatedAt: new Date().toISOString(),
        };
        if (patch.expiresAt === null)
            delete updated.expiresAt;
        if (patch.task === null)
            delete updated.task;
        validateRecord(updated);
        this.db.prepare(`
      UPDATE memory_records SET content = ?, status = ?, confidence = ?, sensitivity = ?,
        tags_json = ?, updated_at = ?, expires_at = ?, supersedes_json = ?, task_ref_json = ? WHERE id = ?
    `).run(updated.content, updated.status, updated.confidence, updated.sensitivity, JSON.stringify(updated.tags), updated.updatedAt, updated.expiresAt ?? null, JSON.stringify(updated.supersedes ?? []), updated.task === undefined ? null : JSON.stringify(updated.task), updated.id);
        return updated;
    }
    forget(id, _reason) {
        this.update(id, { status: 'deleted' });
    }
    inspect(filter = {}) {
        const clauses = [];
        const params = [];
        if (!filter.includeDeleted)
            clauses.push("status != 'deleted'");
        if (filter.scope !== undefined) {
            clauses.push('scope = ?');
            params.push(filter.scope);
        }
        if (filter.type !== undefined) {
            clauses.push('type = ?');
            params.push(filter.type);
        }
        if (filter.status !== undefined) {
            clauses.push('status = ?');
            params.push(filter.status);
        }
        const where = clauses.length === 0 ? '' : ` WHERE ${clauses.join(' AND ')}`;
        const rows = this.db.prepare(`SELECT * FROM memory_records${where} ORDER BY updated_at DESC`).all(...params);
        return rows.map(rowToRecord);
    }
    export() {
        return JSON.stringify(this.inspect({ includeDeleted: true }), null, 2);
    }
    import(serialized) {
        let parsed;
        try {
            parsed = JSON.parse(serialized);
        }
        catch {
            throw new Error('invalid memory export JSON');
        }
        if (!Array.isArray(parsed))
            throw new Error('invalid memory export: expected an array');
        let imported = 0;
        let skipped = 0;
        const insert = this.db.prepare(`
      INSERT INTO memory_records
      (id, type, scope, content, status, confidence, sensitivity, source_json, tags_json,
       created_at, updated_at, expires_at, supersedes_json, task_ref_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        this.db.exec('BEGIN');
        try {
            for (const value of parsed) {
                const record = validateRecord(value);
                if (this.get(record.id) !== undefined) {
                    skipped += 1;
                    continue;
                }
                insert.run(...recordParams(record));
                imported += 1;
            }
            this.db.exec('COMMIT');
        }
        catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
        return { imported, skipped };
    }
    stats() {
        const total = Number(this.db.prepare('SELECT COUNT(*) AS count FROM memory_records').get().count);
        const active = Number(this.db.prepare("SELECT COUNT(*) AS count FROM memory_records WHERE status = 'active'").get().count);
        const pageCount = Number(this.db.prepare('PRAGMA page_count').get().page_count);
        const pageSize = Number(this.db.prepare('PRAGMA page_size').get().page_size);
        return { total, active, pageCount, pageSize };
    }
    backup(destinationPath) {
        mkdirSync(dirname(destinationPath), { recursive: true });
        const records = this.db.prepare('SELECT COUNT(*) AS count FROM memory_records').get().count;
        this.db.exec(`VACUUM INTO '${escapeSqlLiteral(destinationPath)}'`);
        return { path: destinationPath, records };
    }
    repair() {
        const row = this.db.prepare('PRAGMA integrity_check').get();
        const integrity = row.integrity_check ?? 'unknown';
        if (integrity === 'ok')
            this.db.exec('REINDEX');
        return { ok: integrity === 'ok', integrity };
    }
    getSettings() {
        const rows = this.db.prepare('SELECT key, value_json FROM memory_settings').all();
        return Object.fromEntries(rows.map(row => [row.key, JSON.parse(row.value_json)]));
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
}
function recordParams(record) {
    return [
        record.id, record.type, record.scope, record.content, record.status, record.confidence,
        record.sensitivity, JSON.stringify(record.source), JSON.stringify(record.tags),
        record.createdAt, record.updatedAt, record.expiresAt ?? null, JSON.stringify(record.supersedes ?? []), record.task === undefined ? null : JSON.stringify(record.task),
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
        ...(row.expires_at === null ? {} : { expiresAt: row.expires_at }),
        ...(JSON.parse(row.supersedes_json).length === 0 ? {} : { supersedes: JSON.parse(row.supersedes_json) }),
        ...(row.task_ref_json === null ? {} : { task: JSON.parse(row.task_ref_json) }),
    };
}
function validateRecord(value) {
    if (typeof value !== 'object' || value === null)
        throw new Error('invalid memory record');
    const record = value;
    if (typeof record.id !== 'string' || record.id.length === 0
        || !MEMORY_TYPES.has(record.type)
        || !MEMORY_SCOPES.has(record.scope)
        || typeof record.content !== 'string' || record.content.length === 0
        || !MEMORY_STATUSES.has(record.status)
        || typeof record.confidence !== 'number' || record.confidence < 0 || record.confidence > 1
        || !MEMORY_SENSITIVITIES.has(record.sensitivity)
        || typeof record.source !== 'object' || record.source === null
        || !Array.isArray(record.tags)
        || typeof record.createdAt !== 'string' || typeof record.updatedAt !== 'string') {
        throw new Error('invalid memory record');
    }
    return record;
}
function requireNonEmpty(value, field) {
    if (typeof value !== 'string' || value.trim().length === 0)
        throw new Error(`${field} must be non-empty`);
    return value.trim();
}
function normalizeConfidence(value) {
    const result = value ?? 0.8;
    if (!Number.isFinite(result) || result < 0 || result > 1)
        throw new Error('confidence must be between 0 and 1');
    return result;
}
function normalizeTags(tags) {
    if (tags === undefined)
        return [];
    return [...new Set(tags.map(tag => requireNonEmpty(tag, 'tag')))];
}
function normalizeLimit(value) {
    if (value === undefined)
        return 20;
    if (!Number.isInteger(value) || value < 1 || value > 100)
        throw new Error('limit must be an integer between 1 and 100');
    return value;
}
function escapeSqlLiteral(value) {
    return value.replaceAll("'", "''");
}
function escapeLike(value) {
    return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}
const filler = new Set('what which does do how the is are use for please with and from this that our 项目 什么 怎么 时候 这个 那个 记忆 回答 根据 已有 知道 不知 不要 工具 使用 简短 仅根'.split(' '));
/** Adjacent Han characters preserve names that a word segmenter splits into single characters. */
function recallTerms(query) {
    const text = query.slice(0, 2048).toLowerCase();
    const terms = new Set();
    for (const [word] of text.matchAll(/\p{Script=Han}+|[\p{L}\p{N}_-]+/gu)) {
        if (/^\p{Script=Han}/u.test(word)) {
            const chars = Array.from(word);
            for (let i = 1; i < chars.length && terms.size < 64; i++) {
                const pair = chars.slice(i - 1, i + 1).join('');
                if (!filler.has(pair) && !/[的是了和与吗呢请]/u.test(pair))
                    terms.add(pair);
            }
        }
        else if (word.length > 1 && !filler.has(word)) {
            terms.add(word);
        }
        if (terms.size >= 64)
            break;
    }
    // Two projects can share every field name in a question. Require the name next to 项目.
    const name = text.match(/(\p{Script=Han}{2})项目/u)?.[1];
    const subject = name && terms.has(name) && !['当前', '我们', '哪个', '关于', '查询', '一下'].includes(name) ? name : '';
    return { terms: [...terms], subject };
}
//# sourceMappingURL=repository.js.map