import type { MemorySource, MemoryType, MemoryScope, MemoryWriteInput } from './types.ts'

export interface MemoryCandidate extends MemoryWriteInput {
  source: MemorySource
}

const SENSITIVE = /(?:sk-[a-z0-9_-]{8,}|(?:api[_-]?key|token|password|secret|private[_-]?key)\s*[:=]\s*\S+)/i

export function extractMemoryCandidates(text: string, source: MemorySource): MemoryCandidate[] {
  const normalized = text.trim()
  if (normalized.length === 0 || SENSITIVE.test(normalized)) return []
  const patterns: Array<{ regex: RegExp; kind: 'remember' | 'always' | 'decision' }> = [
    { regex: /^(?:请)?记住[：:，,\s]+(.+?)[。.!！]?$/i, kind: 'remember' },
    { regex: /^remember(?: that)?[：:，,\s]+(.+?)[。.!！]?$/i, kind: 'remember' },
    { regex: /^以后(?:都|请)?(?:使用|用|采用|遵循)[：:，,\s]*(.+?)[。.!！]?$/i, kind: 'always' },
    { regex: /^from now on[,:\s]+(.+?)[。.!！]?$/i, kind: 'always' },
    { regex: /^(?:项目|仓库)(?:决定|约定)(?:是|为)?[：:，,\s]*(.+?)[。.!！]?$/i, kind: 'decision' },
    { regex: /^project decision(?: is)?[：:，,\s]+(.+?)[。.!！]?$/i, kind: 'decision' },
  ]
  for (const pattern of patterns) {
    const match = normalized.match(pattern.regex)
    if (match?.[1] === undefined) continue
    const content = cleanContent(match[1])
    if (content.length === 0 || SENSITIVE.test(content)) return []
    return [{
      type: inferType(pattern.kind, content),
      scope: inferScope(pattern.kind, content),
      content,
      confidence: 0.95,
      sensitivity: 'internal',
      source,
      tags: ['auto-captured'],
    }]
  }
  return []
}

function inferType(kind: 'remember' | 'always' | 'decision', content: string): MemoryType {
  if (kind === 'decision' || /项目|仓库|代码|测试|部署|project|repository|code|test|deploy/i.test(content)) return 'decision'
  if (kind === 'always') return 'procedure'
  return /我喜欢|我偏好|我希望|i prefer|i like|my preference/i.test(content) ? 'preference' : 'fact'
}

function inferScope(kind: 'remember' | 'always' | 'decision', content: string): MemoryScope {
  if (kind === 'decision' || /项目|仓库|代码|测试|部署|project|repository|code|test|deploy/i.test(content)) return 'project'
  return 'user'
}

function cleanContent(value: string): string {
  return value.trim().replace(/[。.!！]+$/u, '').trim()
}
