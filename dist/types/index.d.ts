import { MemoryService } from './service.ts';
export * from './types.ts';
export * from './service.ts';
export * from './repository.ts';
export * from './extractor.ts';
export * from './brief.ts';
export * from './curator.ts';
export * from './ui.ts';
export * from './ui-page.ts';
export * from './commands.ts';
export * from './sdk.ts';
export * from './retrieval.ts';
declare module '@deepseek-ai/cordis' {
    interface Context {
        memory: MemoryService;
    }
    interface Events {
        'memory/brief': (payload: {
            agent: unknown;
            brief: string;
            records: unknown[];
        }) => void;
        'memory/settings-changed': (settings: {
            autoCapture: boolean;
            autoCurate: boolean;
            autoInject: boolean;
            maxBriefTokens: number;
        }) => void;
    }
}
export default MemoryService;
declare module '@deepseek-ai/dsh-llm' {
    interface MessageSourceMap {
        'dsh-memory': {
            kind: 'dsh-memory';
            form: 'recall';
            recordIds: string[];
        };
    }
}
//# sourceMappingURL=index.d.ts.map