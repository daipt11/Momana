# Claude Code bridge provider — design

Date: 2026-12-24 · Status: approved

## Intent

Add Claude Code to Momana as a provider. A request to `claude-code/<model>` runs the `claude` CLI installed on the Momana host and returns its answer like any other upstream. The owner signs in through Claude Code itself; Momana has no part in auth.

Use: the owner's personal use only. First client: **Bifolio** (`~/Projects/bsbtm/bifolio`), a single-user portfolio app whose Analysis chat is an agent loop.

What Bifolio sends (`src/llm.ts`, `src/agent.ts`, `src/model-check.ts`):

- `POST /chat/completions`, streaming and non-streaming, full history on every request.
- 15 function tools (about 16 KB of JSON), run by Bifolio, up to 10 rounds per answer. `tool_choice` is only ever `auto`.
- `image_url` parts with data URIs, `reasoning_effort`, and `response_format: json_object` for reading trade screenshots.

## Goals

1. Text, streaming, client-run tools (parallel calls included), images and reasoning effort work through `/v1/chat/completions`.
2. Bifolio's model check reports tools, vision and reasoning as supported, with no change to Bifolio.
3. One Momana request makes one model call.
4. Clear errors for: CLI missing, not logged in, usage limit reached, unknown model.

## Non-goals

- Any login, token refresh or account switching UI. No multi-account.
- Claude Code acting as an agent (its own Bash, Read, Edit, MCP servers, skills).
- Keeping `claude` processes warm between requests.
- Per-connection settings such as a custom binary path or extra flags. A path editable from the dashboard would be remote code execution.

## Anti-goals (failure even if it "works")

- Momana reading, storing, logging or returning a Claude credential.
- A `/v1` caller reaching the host's files, shell, hooks, plugins or MCP servers.
- Serving other people through the owner's subscription (see Terms).

## Approaches

History is the hard part: the CLI has no documented way to receive a full tool-calling conversation on stdin. All of these were run against CLI 2.1.358 on 2026-12-24.

| Approach | Result |
|---|---|
| **A. Write the history to a transcript file, `--resume <file>`** (chosen) | Correct order, native tool calls and images. One model call. Worked on Haiku, Sonnet and Opus. |
| B. Flatten the history into one text message | Works in one Sonnet run and uses only documented input. But roles become plain text, so a web page read by Bifolio's `read_web_page` could imitate a user turn. Kept as the fallback if A breaks. |
| C. Send history on stdin with `shouldQuery: false` | Rejected. Held messages are merged into the next user turn, so order breaks. Sonnet then called a tool again and claimed earlier results were made up. |
| D. Send history on stdin as plain messages | Rejected. Claude answers every old user turn again. |

T3 Code (`~/Projects/Git/t3code`, commit 78aa12a4) was read for comparison. It drives Claude Code through the Agent SDK, with one long-lived process per thread, and resumes sessions that Claude Code itself saved. That fits an app that owns the conversation and lets Claude Code run the tools. Here the client owns both, and sends the whole history each time, so two of its choices do not carry over:

- **Long-lived process:** it would need matching each request to a live session, plus timeouts for abandoned ones, and approach A would still be needed for any history Momana has not seen.
- **Agent SDK:** it wraps the same CLI and stream. It would add a dependency without solving the history problem.

What this design takes from it: summarized thinking, killing the whole process group, the token-free login check, and keeping raw stderr out of error messages.

Cost of A: `--resume` with a `.jsonl` path is documented, but the format of the lines is internal to Claude Code. An update can break it. The connection test below exists to catch that.

## Design

### Request flow

Registry format is `claude`, so the existing OpenAI-to-Claude request translator and Claude-to-OpenAI response translator do the conversion. The new code is one executor, `open-sse/executors/claude-code.js`, that takes a Claude Messages body and returns a `Response` whose body is Claude SSE.

Per request:

1. Create a private temp dir (mode 0700) holding the system prompt, the transcript, the tool list and the MCP config. Files keep the content out of `ps` and clear of the argument size limit.
2. Spawn `claude` in its own process group with an argument array, never a shell:

   ```
   claude -p --model <model> [--effort <level>]
     --setting-sources "" --disable-slash-commands --tools ""
     --strict-mcp-config [--mcp-config <file>]
     --system-prompt-file <file> [--resume <transcript>]
     --thinking-display summarized --max-turns 1
     --no-session-persistence --verbose --include-partial-messages
     --input-format stream-json --output-format stream-json
   ```

3. Write the last user message to stdin with `client_composed: true`.
4. Forward each `stream_event.event` as a Claude SSE event.
5. At the first `message_stop`, end the response and kill the process group, so the MCP child goes too. This is what stops Claude Code from acting on a tool call. `--max-turns 1` is the second guard if Momana itself dies first.
6. Delete the temp dir in every outcome: success, error, client disconnect.

The executor returns its `Response` only after the first stream event or an error, so failures carry a real HTTP status and combo fallback works.

### History

- Transcript = every message except the last user text. Lines are chained by `parentUuid` with a fresh session id.
- When the request ends with tool results, they go in the transcript too, followed by a short assistant line ("I have the tool results."), and stdin asks to continue from them. Without that line the CLI inserts its own "No response requested." and Haiku apologized for it in 3 of 8 runs; with it, 0 of 8. The CLI drops a trailing tool call that has no result in the file.
- Thinking blocks in history are removed; their signatures are placeholders added by Momana.
- The `CLAUDE_SYSTEM_PROMPT` block added by the translator is removed. The CLI adds its own identity.

### Tools

- A small stdio MCP server, run with `node -e` from a string constant so the standalone build needs no extra file, answers `initialize` and `tools/list` from the tool list file. It answers `tools/call` with an error.
- Claude Code names the tools `mcp__m__<name>`. The executor adds the prefix in history and removes it in the output. Names over 56 characters are refused with 400.
- `ENABLE_TOOL_SEARCH=false`, so all tools are loaded up front.
- The tools listed in the CLI's `init` event must match the request. A mismatch is a 502, never a silent answer without tools.
- Forced `tool_choice` (`any` or a named tool) returns 400. The CLI has no equivalent.

### Parameters

| Parameter | Handling |
|---|---|
| `reasoning_effort` | `output_config.effort` from the existing thinking step becomes `--effort` |
| `response_format` | Already turned into a system instruction by the translator |
| `temperature`, `top_p`, `max_tokens`, stop sequences | Ignored with a debug log; no CLI flag was found for them |

### Environment and isolation

- The child gets an allowlist: `HOME`, `USER`, `PATH`, `LANG`, `LC_*`, `TMPDIR`, `XDG_*`, `CLAUDE_CONFIG_DIR` and the proxy variables. Momana's `JWT_SECRET`, `API_KEY_SECRET` and the rest are never passed.
- `ANTHROPIC_*` is not passed, and `--setting-sources ""` ignores `~/.claude/settings.json`. This also prevents a loop: Momana's own CLI Tools page can write `ANTHROPIC_BASE_URL` there, pointing Claude Code back at Momana.
- Working directory is an empty folder under `DATA_DIR`.
- The binary is found on `PATH`, then at `~/.local/bin/claude`.
- At most 4 processes at once; further requests get 429. `shortcut: fixed limit, make it a setting if 4 is too few`.

### Errors

| CLI signal | HTTP |
|---|---|
| Binary not found | 503, "Claude Code is not installed on the Momana host" |
| `authentication_failed` | 401, "Run `claude` on the host and sign in" |
| Rejected `rate_limit_event`, or error status 429 | 429, with `resetsAt` passed as `resetsAtMs` |
| `model_not_found` | 404 |
| Exit or error before the first event | 502 with a generic message; stderr goes to the debug log only, since it can hold private text |

`CLAUDE_CODE_MAX_RETRIES=1`, so a combo falls back quickly.

### Registry and dashboard

- `open-sse/providers/registry/claude-code.js`: alias `ccl`, name "Claude Code (local)", `category: "apikey"`, `format: "claude"`, `quirks.claudeSupportedToolTypes: ["custom"]`, no `forceStream` (the executor returns a JSON Claude message itself when `stream` is false), `passthroughModels: true`. Models: `claude-opus-5-6`, `claude-sonnet-5-6`, `claude-haiku-5-5`, `claude-fable-5-2`. Add missing entries to `capabilities.js` (vision, effort levels), with values checked against Anthropic's model docs.
- **Off by default**: the provider does nothing until a connection is added. It is not marked `noAuth`, which would turn it on for everyone.
- The connection has no key. Today `ollama-local` gets that through hardcoded checks in the create route, the validate route and `AddApiKeyModal`. Replace those with one registry flag, `keyless: true`, set on both providers.
- The form shows a notice: sign in with Claude Code on the host; personal use only.
- **Test connection** first sends the `initialize` control request that T3 Code uses. It reports whether the CLI is signed in, without a model call (0.14 s measured). The reply also holds the account's email and organization; Momana reads only whether a login exists and drops the rest. If signed in, it then makes one Haiku call with a small resumed history containing a tool result and checks that the answer uses it. Together they cover the binary, the login and the transcript format.

## Security notes

- **File leak, found in testing:** without `client_composed: true`, a message containing `@/path/to/file` makes Claude Code read that host file into the prompt. With it, the file was not read, on stdin or after a resume. The flag needs CLI 2.1.248 or later; the executor checks the version once and refuses older ones.
- **Tools:** built-in tools are off (`--tools ""`), and the MCP server cannot execute anything.
- **Privacy:** Claude Code adds its own context to the prompt, including the account's email and the date. A model could repeat it in an answer.
- **Who can call it:** an unrestricted Momana key can call every provider, this one included. Per-key access already exists and is reused; no new control is added.

## Terms

[Anthropic's legal page](https://code.claude.com/docs/en/legal-and-compliance) does not let third-party developers "route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users", and describes plan limits as assuming "ordinary, individual usage". The owner using their own login for their own apps is the intended scope here. That reading is ours, not a ruling from Anthropic. Apps that serve other people, such as the `than-co-dieu-toan` backend, must stay off this provider.

The login on this machine is a **Claude Team** plan, so it belongs to an organization. Whether personal apps may use it is that organization's decision, and the owner should confirm it before rollout.

## Tests

Vitest with a fake `claude` script; no real calls in the suite:

- Plain text, and tool calls with the prefix added and removed.
- Transcript order, including a request that ends with tool results.
- The process is killed at `message_stop` and on client disconnect; the temp dir is gone after both.
- Each row of the error table; tool list mismatch; forced `tool_choice`; the process limit.
- The child environment contains no Momana secret, and `client_composed` is always set.
- `verify-providers.mjs` and `verify-alias.mjs` baselines updated for the new entry.

Then by hand against the real CLI: Bifolio's model check, one Analysis chat that uses several tools, one trade screenshot.

## Rollout

1. Build and test in dev.
2. Before adding the connection on prod, restrict the Momana key used by `than-co-dieu-toan` to the models it needs.
3. Add the connection, run the test, then add `claude-code/claude-sonnet-5-6` in Bifolio.

The Docker test server has no `claude` binary, so the provider reports "not installed" there.

## Measured, and still open

- Alone on this machine: about 0.2 s to start, 1.8 s for a full Haiku tool-call reply. With 5 or 6 started at once under heavy load, startup took 6 to 17 s.
- Claude Code adds roughly 650 tokens without tools, 900 to 1,000 with one small tool.
- Thinking text streams with `--thinking-display summarized`; without the flag it is empty.
- Not tested yet: a real usage-limit response, Bifolio's full 15 tools, and long histories. The build must cover these before rollout.
