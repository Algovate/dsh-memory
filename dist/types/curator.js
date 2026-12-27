export function normalizeMemoryContent(content) {
    return content.trim().replace(/\s+/gu, ' ').toLocaleLowerCase();
}
export function curateMemories(repository, filter) {
    const records = repository.inspect({ ...filter, includeDeleted: false });
    const kept = new Map();
    let duplicatesResolved = 0;
    for (const record of records) {
        const key = `${record.scope}|${record.type}|${normalizeMemoryContent(record.content)}`;
        const existing = kept.get(key);
        if (existing === undefined) {
            kept.set(key, record);
            continue;
        }
        const patch = { status: 'superseded', supersedes: [existing.id] };
        repository.update(record.id, patch);
        duplicatesResolved += 1;
    }
    return { scanned: records.length, duplicatesResolved };
}
//# sourceMappingURL=curator.js.map