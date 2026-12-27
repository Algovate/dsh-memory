export type MemoryScope = 'user' | 'organization' | 'project' | 'worktree' | 'session' | 'task';
export type MemoryType = 'preference' | 'fact' | 'decision' | 'procedure' | 'episode' | 'artifact' | 'warning';
export type MemoryStatus = 'active' | 'pending' | 'superseded' | 'archived' | 'deleted';
export type MemorySensitivity = 'public' | 'internal' | 'sensitive';
export interface MemoryActor {
    agentId?: string;
    role?: 'host' | 'subagent' | 'system';
}
export interface MemoryTaskRef {
    kind: 'task' | 'issue' | 'pr';
    id: string;
    repository?: string;
    status?: string;
}
export interface MemorySource {
    sessionId?: string;
    eventSeq?: number;
    messageId?: string;
    filePath?: string;
    commitSha?: string;
    toolCallId?: string;
    excerptHash?: string;
}
export interface MemoryRecord {
    id: string;
    type: MemoryType;
    scope: MemoryScope;
    content: string;
    status: MemoryStatus;
    confidence: number;
    sensitivity: MemorySensitivity;
    source: MemorySource;
    tags: string[];
    createdAt: string;
    updatedAt: string;
    expiresAt?: string;
    supersedes?: string[];
    task?: MemoryTaskRef;
}
export interface MemoryWriteInput {
    type: MemoryType;
    scope: MemoryScope;
    content: string;
    source?: MemorySource;
    confidence?: number;
    sensitivity?: MemorySensitivity;
    tags?: string[];
    expiresAt?: string;
    supersedes?: string[];
    task?: MemoryTaskRef;
}
export interface MemoryQuery {
    query: string;
    scope?: MemoryScope;
    type?: MemoryType;
    limit?: number;
    task?: MemoryTaskRef;
}
export interface MemorySearchResult {
    records: MemoryRecord[];
    complete: boolean;
}
export interface MemoryStatusSnapshot {
    enabled: boolean;
    sessionsStarted: number;
    sessionsEnded: number;
    lastSessionId?: string;
}
export interface MemoryRuntimeSettings {
    autoCapture: boolean;
    autoCurate: boolean;
    autoInject: boolean;
    maxBriefTokens: number;
}
export interface MemoryPermissionRule {
    readScopes: MemoryScope[];
    writeScopes: MemoryScope[];
    writeTypes?: MemoryType[];
}
export interface MemoryPermissionsConfig {
    agents?: Record<string, MemoryPermissionRule>;
}
export interface MemorySettingsPatch {
    autoCapture?: boolean;
    autoCurate?: boolean;
    autoInject?: boolean;
    maxBriefTokens?: number;
}
export interface MemoryExplanation {
    record: MemoryRecord;
    source: MemorySource;
    related: MemoryRecord[];
}
//# sourceMappingURL=types.d.ts.map