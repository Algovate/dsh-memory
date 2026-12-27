# Beta release checklist

## Package

- Node.js `>=22.5.0` because the package uses `node:sqlite`.
- Run `npm test`, `npm run typecheck` and `npm run build`.
- Run `npm pack --dry-run` and confirm only `dist`, `src`, README, changelog and license files are included.
- Publish with an explicit beta tag such as `npm publish --tag beta`.

## Runtime safety

- Keep `autoCapture` and `autoInject` disabled by default.
- Back up the SQLite file before schema migrations.
- Use `/memory repair` after an abnormal shutdown.
- Review sensitive path rules before enabling automatic capture.
- Treat vector providers as optional and allow a lexical-only fallback.

## Performance targets

- Local lexical search P95 below 150ms for 10,000 records.
- Memory Brief generation does not block a normal CRUD request.
- Vector embedding failures fall back to lexical ranking.
- SQLite uses WAL mode for file-backed databases and bounded result limits.
