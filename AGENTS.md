# AGENTS.md

Read `CLAUDE.md` in this directory first — it is the source of truth for commands, architecture and conventions. Before editing anything under `open-sse/`, also read `open-sse/AGENTS.md`.

Essentials:
- Plain JavaScript ESM, no TypeScript. Conventional Commits.
- Security first: never print, log or commit API keys/tokens/`.env*` contents. Preserve the `X-Forwarded-For` handling in `custom-server.js`.
- Tests: `cd tests && npx vitest run <file>`. The suite is not all-green on a clean checkout; judge regressions with `node tests/__baseline__/verify-no-regression.mjs`, not a raw run.
- WARNING: the test suite writes into the real data dir (`~/.9router`). Never run tests on the production host. Run vitest with `CI=true` so it does not write new snapshots.
- Keep the diff against `upstream` small: one focused change per commit, no drive-by refactors or formatting changes.
- Do not commit, push, or touch `~/.9router` unless the task says so.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
