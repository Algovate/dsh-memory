import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-app-boot'
import { MemoryService } from './service.js'

export * from './types.js'
export * from './service.js'
export * from './repository.js'
export * from './extractor.js'
export * from './brief.js'
export * from './curator.js'
export * from './ui.js'
export * from './ui-page.js'
export * from './commands.js'
export * from './sdk.js'
export * from './retrieval.js'

declare module '@deepseek-ai/cordis' {
  interface Context {
    memory: MemoryService
  }

  interface Events {
    'memory/brief': (payload: { agent: unknown; brief: string; records: unknown[] }) => void
    'memory/settings-changed': (settings: { autoCapture: boolean; autoCurate: boolean; autoInject: boolean; maxBriefTokens: number }) => void
  }
}

export default MemoryService

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'dsh-memory': { kind: 'dsh-memory'; form: 'recall'; recordIds: string[] }
  }
}
