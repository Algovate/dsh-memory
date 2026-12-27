# Beta release checklist

## Package

- Node.js `>=24.9.0` because the package uses `node:sqlite`.
- Run `npm test`, `npm run typecheck` and `npm run build`.
- Run `npm run package:check` and confirm the package contains the verified `dist/index.js`, declaration files, README, changelog, license, docs and examples.
- Push a semantic version tag such as `v0.2.2-alpha.2`. GitHub Actions publishes with npm provenance after Trusted Publishing is configured.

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
