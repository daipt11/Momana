# AGENTS.md

Read `CLAUDE.md` in this directory first — it is the source of truth for commands, architecture and conventions. Before editing anything under `open-sse/`, also read `open-sse/AGENTS.md`.

Essentials:
- Plain JavaScript ESM, no TypeScript. Conventional Commits.
- Security first: never print, log or commit API keys/tokens/`.env*` contents. Preserve the `X-Forwarded-For` handling in `custom-server.js`.
- Tests: `cd tests && npx vitest run <file>`. The suite is not all-green on a clean checkout; judge regressions with `node tests/__baseline__/verify-no-regression.mjs`, not a raw run.
- WARNING: the test suite writes into the real data dir (`~/.9router`). Never run tests on the production host. Run vitest with `CI=true` so it does not write new snapshots.
- Keep the diff against `upstream` small: one focused change per commit, no drive-by refactors or formatting changes.
- Do not commit, push, or touch `~/.9router` unless the task says so.
