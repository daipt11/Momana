# Claude Code Bridge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `claude-code` provider that answers `/v1` requests by running the locally installed `claude` CLI, with streaming, client-run tools, images and reasoning effort.

**Architecture:** The registry entry uses format `claude`, so the existing translators convert to and from OpenAI. A pure module turns a Claude Messages body into CLI files and stdin; a service module finds, spawns and kills the CLI; an executor joins them and returns a `Response` of Claude SSE.

**Tech Stack:** Plain JavaScript (ESM), Node 22 `child_process`, vitest in `tests/`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-24-claude-code-bridge-design.md`

## Global Constraints

- Momana never reads, stores, logs or returns a Claude credential, email or organization.
- `claude` is spawned with an argument array, never a shell, in its own process group.
- Every stdin user message carries `client_composed: true`. Minimum CLI version: `2.1.248`.
- CLI flags are exactly those in the spec's "Request flow" block. `ENABLE_TOOL_SEARCH=false` and `CLAUDE_CODE_MAX_RETRIES=1` are set in the child.
- Child environment is an allowlist: `HOME`, `USER`, `PATH`, `LANG`, `LC_*`, `TMPDIR`, `XDG_*`, `CLAUDE_CONFIG_DIR`, and `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `NO_PROXY` in both cases. No `ANTHROPIC_*`.
- MCP server name is `m`; the tool prefix is `mcp__m__`; client tool names over 56 characters are refused with 400.
- At most 4 processes at once; the next request gets 429.
- The provider is off until a connection is added. Do not mark it `noAuth` in the registry.
- Work on branch `feat/claude-code-bridge`. `docs/` is gitignored, so the spec and plan need `git add -f`. Commit messages follow Conventional Commits.
- Run tests from `tests/` with `npx vitest run <path>`. The full suite is not green on a plain checkout. Compare failing tests with a run from the branch point; `verify-no-regression.mjs` only works under a path containing `/app/`, which this checkout is not.

## Review Focus

1. Vietnamese text split across two stdout chunks: characters must arrive intact (Task 3).
2. The client disconnects before Claude has produced anything: no process or temp dir is left behind (Task 3).
3. The CLI dies halfway through an answer: the client gets an error event, never a truncated answer that looks complete (Task 3).
4. Bifolio trims old history, so a tool result can arrive without its tool call: the orphan is dropped and the request still works (Task 1).
5. The last message is from the assistant, or its content is empty: the request still produces one valid stdin message (Task 1).

## File Structure

| File | Responsibility |
|---|---|
| `open-sse/services/claudeCodeRequest.js` (new) | Pure: Claude body to CLI input |
| `open-sse/services/claudeCodeCli.js` (new) | Find, version-check, spawn and kill the CLI; sign-in check |
| `open-sse/executors/claude-code.js` (new) | One request end to end, plus the connection test |
| `open-sse/providers/registry/claude-code.js` (new) | Registry entry |
| `tests/helpers/fakeClaude.js` (new) | Generates a fake `claude` executable for tests |

---

### Task 1: Turn a Claude body into CLI input

**Files:**
- Create: `open-sse/services/claudeCodeRequest.js`
- Test: `tests/unit/claude-code-request.test.js`

**Interfaces:**
- Produces:
  - `TOOL_PREFIX = "mcp__m__"`
  - `class ClaudeCodeRequestError extends Error` (always means HTTP 400)
  - `buildCliInput(body, { cwd, version }) -> { model, effort: string|null, systemPrompt: string, transcript: object[], stdinMessage: object, tools: {name, description, inputSchema}[] }`

- [ ] **Step 1: Write the failing tests**

Use a helper `build = (body) => buildCliInput({ model: "claude-haiku-5-5", messages: [], ...body }, { cwd: "/w", version: "2.1.358" })`.

```js
const hist = [
  { role: "user", content: "Price of BTC?" },
  { role: "assistant", content: [
    { type: "thinking", thinking: "x", signature: "s" },
    { type: "tool_use", id: "t1", name: "get_price", input: { symbol: "BTC" }, cache_control: { type: "ephemeral" } } ] },
  { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "91234" }] },
];

it("puts a single user message on stdin with client_composed and no transcript", () => {
  const r = build({ messages: [{ role: "user", content: "hi @/etc/passwd" }] });
  expect(r.transcript).toEqual([]);
  expect(r.stdinMessage).toEqual({ type: "user", client_composed: true, parent_tool_use_id: null,
    message: { role: "user", content: [{ type: "text", text: "hi @/etc/passwd" }] } });
});
it("keeps trailing tool results in the transcript and sends Continue.", () => {
  const r = build({ messages: hist });
  expect(r.transcript.map((l) => l.type)).toEqual(["user", "assistant", "user"]);
  expect(r.stdinMessage.message.content).toEqual([{ type: "text", text: "Continue." }]);
});
it("chains lines, prefixes tool names, drops thinking and cache_control", () => {
  const [a, b, c] = build({ messages: hist }).transcript;
  expect(a.parentUuid).toBeNull();
  expect(b.parentUuid).toBe(a.uuid);
  expect(c.parentUuid).toBe(b.uuid);
  expect(new Set([a.sessionId, b.sessionId, c.sessionId]).size).toBe(1);
  expect(b.message.content).toEqual([{ type: "tool_use", id: "t1", name: "mcp__m__get_price", input: { symbol: "BTC" } }]);
  expect(b.message.stop_reason).toBe("tool_use");
});
it("drops a tool result whose call is missing", () => {
  const r = build({ messages: [hist[2], { role: "user", content: "And now?" }] });
  expect(JSON.stringify(r.transcript)).not.toContain("tool_result");
  expect(r.stdinMessage.message.content[0].text).toBe("And now?");
});
it.each([[[{ role: "user", content: "a" }, { role: "assistant", content: "b" }]], [[{ role: "user", content: "" }]]])(
  "still sends one valid stdin message", (messages) => {
  expect(build({ messages }).stdinMessage.message.content).toEqual([{ type: "text", text: "Continue." }]);
});
it("joins system blocks without the injected Claude Code identity", () => {
  expect(build({ system: [{ type: "text", text: CLAUDE_SYSTEM_PROMPT }, { type: "text", text: "Be terse" }] }).systemPrompt).toBe("Be terse");
});
it("maps effort and tools", () => {
  const r = build({ output_config: { effort: "low" }, tools: [{ name: "f", description: "d", input_schema: { type: "object", properties: {} } }] });
  expect(r.effort).toBe("low");
  expect(r.tools).toEqual([{ name: "f", description: "d", inputSchema: { type: "object", properties: {} } }]);
  expect(build({}).effort).toBeNull();
});
it.each([
  [{ tool_choice: { type: "any" }, tools: [{ name: "f" }] }],
  [{ tool_choice: { type: "tool", name: "f" }, tools: [{ name: "f" }] }],
  [{ tools: [{ name: "x".repeat(57) }] }],
  [{ tools: [{ type: "web_search_20250305", name: "web_search" }] }],
])("refuses what the CLI cannot do", (body) => {
  expect(() => build(body)).toThrow(ClaudeCodeRequestError);
});
it("drops tools when tool_choice is none", () => {
  expect(build({ tool_choice: { type: "none" }, tools: [{ name: "f" }] }).tools).toEqual([]);
});
```

- [ ] **Step 2: Run and see them fail**

Run: `cd tests && npx vitest run unit/claude-code-request.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `buildCliInput`**

Decisions the tests do not show:

- Accept string or block content; text blocks that are empty are removed, and a message left with no blocks is dropped.
- Split rule: the last message goes to stdin only if it is a user message with content and no `tool_result` block. Otherwise the whole history is the transcript and stdin is `Continue.`.
- A transcript line has exactly these fields, the shape that worked against CLI 2.1.358:

```js
{ parentUuid, isSidechain: false, userType: "external", cwd, sessionId, version, type: role, uuid, timestamp,
  message: role === "assistant"
    ? { id: "msg_" + 24 hex chars, type: "message", role, model, content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }
    : { role, content } }
```

- A tool with no `input_schema` gets `{ type: "object", properties: {} }`.

- [ ] **Step 4: Run and see them pass**

Same command. Expected: PASS.

- [ ] **Step 5: Commit** — `feat(claude-code): build CLI input from a Claude request`

---

### Task 2: Run the CLI safely

**Files:**
- Create: `open-sse/services/claudeCodeCli.js`, `tests/helpers/fakeClaude.js`
- Test: `tests/unit/claude-code-cli.test.js`

**Interfaces:**
- Produces:
  - `findClaude() -> string|null`: first executable `claude` on `PATH`, then `~/.local/bin/claude`.
  - `getClaudeVersion(bin) -> Promise<string>`, cached by `fs.realpathSync(bin)` so an updated CLI is checked again.
  - `isSupportedVersion(version) -> boolean`
  - `childEnv(source = process.env) -> object`
  - `spawnClaude(bin, args, { cwd }) -> ChildProcess` with piped stdio
  - `killClaude(child) -> void`: `SIGKILL` to the group (`process.kill(-pid)`), `child.kill` on Windows; safe to call twice.
  - `readSignIn(bin) -> Promise<{ signedIn: boolean }>`
  - `MCP_SERVER_SOURCE: string` and `buildArgs(input, paths) -> string[]`, where `paths` is `{ systemPrompt, transcript|null, mcpConfig|null }`
  - Helper: `makeFakeClaude(scenario) -> { bin, calls(), cleanup() }`. `scenario` is `{ version?, lines?, hang?, exitCode?, stderr?, control?, splitUtf8? }`. The generated Node script answers `--version`, records `{ argv, env, stdin, files, pid }` per run beside itself (`files` holds the contents of every path passed in argv, read before exit), then prints `lines` as JSON lines. Settings are embedded in the script, because the environment is filtered.

- [ ] **Step 1: Write the failing tests**

```js
it("passes only allowlisted variables", () => {
  const env = childEnv({ PATH: "/b", HOME: "/h", LC_ALL: "C", https_proxy: "p", CLAUDE_CONFIG_DIR: "/c",
    JWT_SECRET: "1", API_KEY_SECRET: "2", INITIAL_PASSWORD: "3", ANTHROPIC_BASE_URL: "4", ANTHROPIC_API_KEY: "5", NODE_OPTIONS: "6" });
  expect(env).toEqual({ PATH: "/b", HOME: "/h", LC_ALL: "C", https_proxy: "p", CLAUDE_CONFIG_DIR: "/c",
    ENABLE_TOOL_SEARCH: "false", CLAUDE_CODE_MAX_RETRIES: "1" });
});
it.each([["2.1.247", false], ["2.1.248", true], ["2.1.358", true], ["2.2.0", true], ["1.9.999", false], ["", false]])(
  "supports %s: %s", (v, ok) => expect(isSupportedVersion(v)).toBe(ok));
it("builds the exact flags", () => {
  const args = buildArgs({ model: "m1", effort: "low" }, { systemPrompt: "/s", transcript: "/t.jsonl", mcpConfig: "/m" });
  expect(args).toEqual(["-p", "--model", "m1", "--effort", "low", "--setting-sources", "", "--disable-slash-commands",
    "--tools", "", "--strict-mcp-config", "--mcp-config", "/m", "--system-prompt-file", "/s", "--resume", "/t.jsonl",
    "--thinking-display", "summarized", "--max-turns", "1", "--no-session-persistence", "--verbose",
    "--include-partial-messages", "--input-format", "stream-json", "--output-format", "stream-json"]);
});
it("omits optional flags", () => {
  const args = buildArgs({ model: "m1", effort: null }, { systemPrompt: "/s", transcript: null, mcpConfig: null });
  for (const f of ["--effort", "--resume", "--mcp-config"]) expect(args).not.toContain(f);
});
it("kills the whole group", async () => { /* spawn a fake with hang:true that starts a `sleep 60` child; after killClaude both pids are gone within 2 s */ });
it.each([
  [{ email: "a@b.c", subscriptionType: "Claude Team" }, true],
  [{ tokenSource: "none", apiProvider: "firstParty" }, false],
])("reads only whether a login exists", async (account, signedIn) => {
  const fake = makeFakeClaude({ control: { account } });
  expect(await readSignIn(fake.bin)).toEqual({ signedIn });
});
it("the MCP server lists tools and refuses calls", async () => {
  // run `node -e MCP_SERVER_SOURCE <toolsFile>`, send initialize, tools/list, tools/call
  // initialize echoes protocolVersion; tools/list equals the file; tools/call returns an `error` object
});
```

Fill in the two commented bodies exactly as described; they need process handling, not decisions.

- [ ] **Step 2: Run and see them fail** — `npx vitest run unit/claude-code-cli.test.js`

- [ ] **Step 3: Implement**

- `readSignIn` spawns with the same isolation flags but no prompt, writes `{"type":"control_request","request_id":"1","request":{"subtype":"initialize"}}`, reads `response.response.account`, then kills the process. Signed in means any of `email`, `subscriptionType`, `apiKeySource`, or a `tokenSource` other than `none`. Limit: 15 s. Nothing else from the reply leaves the function.
- `MCP_SERVER_SOURCE` is CommonJS text for `node -e`, answers unknown methods with a JSON-RPC error, and ignores notifications.

- [ ] **Step 4: Run and see them pass**

- [ ] **Step 5: Commit** — `feat(claude-code): run the claude CLI in isolation`

---

### Task 3: The executor

**Files:**
- Create: `open-sse/executors/claude-code.js`
- Test: `tests/unit/claude-code-executor.test.js`

**Interfaces:**
- Consumes: everything from Tasks 1 and 2.
- Produces:
  - `class ClaudeCodeExecutor extends BaseExecutor`, constructor `({ findBinary = findClaude, maxProcesses = 4, firstEventTimeoutMs = 75_000 } = {})`. Provider id `claude-code`. Sets `this.noAuth = true` on the instance, so a 401 skips `chatCore`'s token refresh retries.
  - `execute({ model, body, signal, log }) -> { response, url: "claude-code://local", headers: {}, transformedBody: body }`
  - `parseError(response, bodyText) -> { status, message, resetsAtMs? }`
  - `testClaudeCodeConnection(executor?) -> Promise<{ valid: boolean, error: string|null }>`

- [ ] **Step 1: Write the failing tests**

Each test uses `makeFakeClaude`. `ev(event)` wraps an event as `{ type: "stream_event", event }`; `init(tools)` is `{ type: "system", subtype: "init", tools }`.

| Test | Assertion |
|---|---|
| streams text | status 200, content type `text/event-stream`, body holds `event: message_start` through `event: message_stop` in order, `data:` equal to the original events |
| strips the tool prefix | `content_block_start` for `mcp__m__get_price` is sent as `get_price`, without `caller` |
| two parallel tool calls | both blocks arrive, then the response ends |
| stops at `message_stop` | the fake then hangs; the response still ends and the pid is gone within 2 s |
| Vietnamese text split mid-character (`splitUtf8: true`) | the text equals `"Giá Bitcoin đang tăng"` |
| client cancels mid-stream | pid gone, temp dir gone |
| `signal` aborts before the first event | rejects with `AbortError`; pid gone, temp dir gone |
| CLI exits after `message_start` only | body ends with `event: error`, type `api_error`, and no `message_stop` |
| tool list mismatch | `init(["mcp__m__other"])` gives 502 |
| fifth concurrent request | 429; after one finishes, the next succeeds |
| no first event within `firstEventTimeoutMs: 200` | 502, pid gone |
| files are private | temp dir mode `0o700`; prompt text appears in no argv entry |
| stdin | recorded stdin has `client_composed: true` |

Error table, one `it.each` case per row; the message must contain the quoted text:

| Fake output | Status | Message |
|---|---|---|
| `findBinary` returns null | 503 | `Claude Code is not installed on the Momana host` |
| version `2.1.100` | 503 | `2.1.248` |
| assistant `error: "authentication_failed"` | 401 | `Run \`claude\` on the host and sign in` |
| `rate_limit_event` with `rate_limit_info: { status: "rejected", resetsAt: 1798105800 }` | 429 | `resetsAtMs` is `1798105800000` through `parseError` |
| assistant `error: "model_not_found"`, `api_error_status: 404` | 404 | the model id |
| result `is_error: true`, `api_error_status: 429` | 429 | `usage limit` |
| exit code 1, `stderr: "secret /home/x"` | 502 | does not contain `secret` |
| `ClaudeCodeRequestError` | 400 | its message |

Connection test cases: not signed in gives `{ valid: false }` with the sign-in message and starts no model run; an answer containing the code gives `{ valid: true, error: null }`; an answer without it gives `valid: false` with `did not read the resumed conversation`.

- [ ] **Step 2: Run and see them fail** — `npx vitest run unit/claude-code-executor.test.js`

- [ ] **Step 3: Implement `ClaudeCodeExecutor`**

- Override `execute` fully; nothing from `BaseExecutor`'s fetch path applies.
- Temp dir: `fs.mkdtemp` under `os.tmpdir()`, prefix `momana-cc-`. It holds `system.txt`, `history.jsonl`, `tools.json` and `mcp.json`. The MCP config command is `process.execPath` with `["-e", MCP_SERVER_SOURCE, toolsFile]`.
- Working directory: `<getWritableDataDir()>/claude-code-cwd`, created empty.
- One idempotent `finish()` kills the group, removes the temp dir and frees the slot. Every path goes through it.
- Read stdout with `readline`, which handles split UTF-8. Return the `Response` on the first `stream_event`; a failure before that returns a JSON error `Response` with `{ error: { message }, resetsAtMs? }`.
- Raw stderr goes to `log?.debug` only. Ignored parameters (`temperature`, `top_p`, `max_tokens`, `stop_sequences`) get one debug line.
- Comment on the process limit: `shortcut: fixed limit, make it a setting if 4 is too few`.
- `testClaudeCodeConnection`: check binary, version and `readSignIn`, then run `claude-haiku-5-5` with history user, `tool_use` `get_code`, `tool_result` `MOMANA-<random 4 digits>`, user `Reply with the code only.`

- [ ] **Step 4: Run and see them pass**

- [ ] **Step 5: Commit** — `feat(claude-code): executor that streams the CLI answer`

---

### Task 4: Register the provider and its connection

**Files:**
- Create: `open-sse/providers/registry/claude-code.js`
- Modify: `open-sse/providers/registry/index.js` (run `scripts/migrate-registry.mjs` if it still fits; otherwise add the import in the generated style), `open-sse/executors/index.js`, `open-sse/providers/capabilities.js:234`, `open-sse/providers/registry/ollama-local.js`, `open-sse/providers/schema.js`, `src/shared/constants/providers.js:32`, `src/app/api/providers/route.js:121`, `src/app/api/providers/validate/route.js:95`, `src/app/api/providers/[id]/test/testUtils.js:290`, `src/app/(dashboard)/dashboard/providers/[id]/AddApiKeyModal.js`, `tests/__baseline__/providers-baseline.json`
- Test: `tests/unit/claude-code-provider.test.js`

**Interfaces:**
- Consumes: `ClaudeCodeExecutor`, `testClaudeCodeConnection`.
- Produces: registry flag `keyless: true`, exposed as `AI_PROVIDERS[id].keyless`.

- [ ] **Step 1: Write the failing tests**

```js
it("is registered, keyless, and off by default", () => {
  expect(AI_PROVIDERS["claude-code"]).toMatchObject({ name: "Claude Code (local)", keyless: true });
  expect(AI_PROVIDERS["claude-code"].noAuth).toBeUndefined();
  expect(AI_PROVIDERS["ollama-local"].keyless).toBe(true);
  expect(PROVIDERS["claude-code"]).toMatchObject({ format: "claude", forceStream: true });
  expect(getExecutor("claude-code")).toBeInstanceOf(ClaudeCodeExecutor);
});
it.each(["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5", "claude-fable-5-2"])(
  "%s supports vision and adaptive effort", (m) => {
  expect(getCapabilitiesForModel("claude-code", m)).toMatchObject({ vision: true, reasoning: true, thinkingFormat: "claude-adaptive" });
});
it("carries an OpenAI reasoning_effort through to the CLI input", () => {
  // translateRequest("openai", "claude", "claude-haiku-5-5", { messages, reasoning_effort: "low" }, true, null, "claude-code") then buildCliInput: effort is "low"
});
```

Route tests, following `tests/unit/compatible-provider-connections.test.js`: creating a `claude-code` connection without a key returns 201 or 200 as `ollama-local` does today; an `openai` connection without a key still returns 400; validate for `claude-code` returns the mocked `testClaudeCodeConnection` result, including its `error`.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement**

Registry entry:

```js
{ id: "claude-code", priority: 45, alias: "ccl", category: "apikey", keyless: true,
  display: { name: "Claude Code (local)", icon: "terminal", color: "#D97757", textIcon: "CC", website: "https://code.claude.com",
    notice: { text: "Runs the claude CLI installed on this machine. Sign in with Claude Code on the host first; Momana never sees the login. Personal use only: do not serve other people through a Claude subscription." } },
  transport: { baseUrl: "claude-code://local", format: "claude", forceStream: true },
  passthroughModels: true, serviceKinds: ["llm"],
  models: [ opus 5.6, sonnet 5.6, haiku 5.5, fable 5.2 as { id, name } ] }
```

- Capabilities go under `PROVIDER_CAPABILITIES["claude-code"]`, because the global Haiku pattern uses the older budget format, which carries no effort. Take context window and output limits from Anthropic's current model docs, not from memory.
- Replace each `provider !== "ollama-local"` key check with the `keyless` flag. In the modal, add `isKeyless` and use it at lines 159, 160, 187, 346, 364 and 552; the default name is the provider's display name. Keep `isOllamaLocal` for the host URL field and its help text (lines 99, 348, 415).
- `testUtils.js` and `validate/route.js` get a `claude-code` case that returns `testClaudeCodeConnection()`.
- Regenerate the baseline with `node tests/__baseline__/snapshot-providers.mjs`. The diff must contain only the `claude-code` addition.

- [ ] **Step 4: Verify**

Run in parallel: the four `claude-code-*` test files; `node tests/__baseline__/verify-providers.mjs`; `node tests/__baseline__/verify-alias.mjs`; `npx eslint open-sse/executors open-sse/services src/app/api/providers "src/app/(dashboard)/dashboard/providers"`.
Expected: all pass, no new lint errors.

- [ ] **Step 5: Commit** — `feat(providers): add Claude Code (local) provider`

---

### Task 5: Prove it against the real CLI

**Files:**
- Create: `tests/translator/real/claude-code.real.test.js`
- Modify: `CHANGELOG.md` (Unreleased, Features), `docs/ARCHITECTURE.md` (one paragraph on the CLI-backed executor)

**Interfaces:**
- Consumes: the running provider.

- [ ] **Step 1: Write the real tests**, skipped unless `CLAUDE_CODE_REAL=1`. They spend the owner's quota, so use Haiku except where noted, and run the cases concurrently, at most 4 at once.

| Case | Assertion |
|---|---|
| `testClaudeCodeConnection()` | `valid: true` |
| 15 tools, about 16 KB of definitions, two needed | two tool calls with the client's own names |
| Continue after results, three rounds (Sonnet) | answer uses the last result; no repeated call |
| History of 60 messages, about 100 KB | answer recalls a word from message 1 |
| Image from Bifolio's model check (`TEST_IMAGE_BASE64`) | answer contains `47` |
| `reasoning_effort: "high"` (Sonnet) | thinking text is not empty |
| Message with `@<path to a temp file holding a marker>`, last and in history | marker never appears |
| Four requests at once | all succeed; print each startup time |

- [ ] **Step 2: Run them** — `CLAUDE_CODE_REAL=1 npx vitest run translator/real/claude-code.real.test.js`. Expected: PASS. If a history case fails, stop and report; the spec's fallback is approach B, and that is the owner's decision.

- [ ] **Step 3: Check regressions** — run the full suite with `--reporter=json` on the branch and in a worktree at the branch point, then diff the sorted `file :: fullName` lists of failed tests. Expected: nothing fails on the branch that passed at the branch point.

- [ ] **Step 4: Try it in the dev server** on a spare port with a temporary `DATA_DIR`. Add the connection on the dashboard, press Test, then send one streaming and one `stream: false` request with a tool. The second must return valid JSON with `tool_calls`.

- [ ] **Step 5: Commit** — `test(claude-code): real CLI coverage and docs`

---

## After the build (owner's steps)

1. Confirm that the Claude Team organization allows this use, or sign Claude Code in with a personal account.
2. Restrict the Momana key used by `than-co-dieu-toan` before the connection exists on prod.
3. Deploy, add the connection, press Test.
4. In Bifolio, add `claude-code/claude-sonnet-5-6`, run its model check, then one Analysis chat with several tools and one trade screenshot.

Not provable in advance: the reply for a real exhausted limit. The tests use the documented event shape; check the first real one in the logs.
