// Runs the local `claude` CLI for one request and streams its answer as Claude SSE.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomInt } from "node:crypto";
import { createInterface } from "node:readline";
import { BaseExecutor } from "./base.js";
import { buildCliInput, ClaudeCodeRequestError, TOOL_PREFIX } from "../services/claudeCodeRequest.js";
import {
  findClaude, getClaudeVersion, isSupportedVersion, readSignIn, spawnClaude, killClaude, buildArgs, MCP_SERVER_SOURCE,
} from "../services/claudeCodeCli.js";
import { getWritableDataDir } from "../utils/writableDataDir.js";
import { CLAUDE_BLOCK, ROLE } from "../translator/schema/index.js";
import { STREAM_STALL_TIMEOUT_MS } from "../config/runtimeConfig.js";

const LOG_TAG = "CLAUDE-CODE";
const TEST_MODEL = "claude-haiku-5-5";
const TEST_TIMEOUT_MS = 90_000;
const IGNORED_PARAMS = ["temperature", "top_p", "max_tokens", "stop_sequences"];

// Client-facing texts are fixed: CLI output can hold paths, emails or tokens.
const NOT_INSTALLED = "Claude Code is not installed on the Momana host";
const TOO_OLD = "Claude Code 2.1.248 or newer is required on the Momana host";
const NOT_SIGNED_IN = "Run `claude` on the host and sign in";
const USAGE_LIMIT = "Claude Code usage limit reached";
const FAILED = { status: 502, message: "Claude Code failed; see the Momana debug log" };

function classify(error, status, model) {
  if (error === "authentication_failed") return { status: 401, message: NOT_SIGNED_IN };
  if (error === "model_not_found") return { status: 404, message: `Claude Code cannot use the model ${model}` };
  if (error === "rate_limit" || status === 429) return { status: 429, message: USAGE_LIMIT };
  return null;
}

const errorResponse = ({ status, message, resetsAtMs }) => new Response(
  JSON.stringify({ error: { message }, resetsAtMs }),
  { status, headers: { "Content-Type": "application/json" } },
);

const abortError = () => new DOMException("The request was aborted", "AbortError");

// Momana exiting mid-request must not leave prompt files or CLI processes behind.
const activeRuns = new Set();
process.once("exit", () => activeRuns.forEach((finish) => finish()));

// Folds one Claude stream event into the non-streaming message.
function collect(message, partialJson, event) {
  const { type, index, delta } = event;
  if (type === "content_block_start") message.content[index] = { ...event.content_block };
  else if (type === "content_block_delta") {
    const block = message.content[index];
    if (delta.type === "text_delta") block.text += delta.text;
    else if (delta.type === "thinking_delta") block.thinking += delta.thinking;
    else if (delta.type === "signature_delta") block.signature = (block.signature || "") + delta.signature;
    else if (delta.type === "input_json_delta") partialJson[index] = (partialJson[index] || "") + delta.partial_json;
  } else if (type === "message_delta") {
    Object.assign(message, delta);
    message.usage = { ...message.usage, ...event.usage };
  } else if (type === "message_stop") {
    message.content.forEach((block, i) => {
      if (block.type === CLAUDE_BLOCK.TOOL_USE) block.input = JSON.parse(partialJson[i] || "{}");
    });
    message.content = message.content.filter(Boolean);
  }
}

export class ClaudeCodeExecutor extends BaseExecutor {
  constructor({ findBinary = findClaude, maxProcesses = 4, firstEventTimeoutMs = 75_000, stallTimeoutMs = STREAM_STALL_TIMEOUT_MS } = {}) {
    super("claude-code", {});
    this.noAuth = true;
    this.findBinary = findBinary;
    // shortcut: fixed limit, make it a setting if 4 is too few
    this.maxProcesses = maxProcesses;
    this.firstEventTimeoutMs = firstEventTimeoutMs;
    this.stallTimeoutMs = stallTimeoutMs;
    this.running = 0;
  }

  parseError(response, bodyText) {
    let data;
    try {
      data = JSON.parse(bodyText);
    } catch {}
    return {
      status: response.status,
      message: data?.error?.message || `HTTP ${response.status}`,
      ...(data?.resetsAtMs ? { resetsAtMs: data.resetsAtMs } : {}),
    };
  }

  async execute({ model, body, stream = true, signal, log }) {
    if (signal?.aborted) throw abortError();
    const ignored = IGNORED_PARAMS.filter((key) => body[key] !== undefined);
    if (ignored.length) log?.debug?.(LOG_TAG, `ignored parameters: ${ignored.join(", ")}`);
    const response = this.running >= this.maxProcesses
      // resetsAtMs keeps a busy hit from backing the account off like a real rate limit.
      ? errorResponse({ status: 429, message: "Claude Code is busy: too many requests at once", resetsAtMs: Date.now() + 1000 })
      // body.model is the name without the thinking suffix.
      : await this.run({ ...body, model: body.model || model }, stream, signal, log);
    return { response, url: "claude-code://local", headers: {}, transformedBody: body };
  }

  // Takes its slot before any await. Streaming resolves on the first event, non-streaming on message_stop;
  // a failure before that resolves an error status.
  run(body, stream, signal, log) {
    this.running++;
    return new Promise((resolve, reject) => {
      const encoder = new TextEncoder();
      let child, dir, timer, controller, assistantFailure, rateLimit, expectedTools;
      let message = null;
      const partialJson = [];
      let started = false;
      // True once the caller holds the streaming Response.
      let returned = false;
      let done = false;

      const finish = () => {
        if (done) return;
        done = true;
        activeRuns.delete(finish);
        this.running--;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        if (child) killClaude(child);
        // Sync, so the prompt is gone from disk even if the process exits right after.
        try {
          if (dir) fs.rmSync(dir, { recursive: true, force: true });
        } catch {}
      };
      activeRuns.add(finish);
      const arm = (ms, message) => {
        clearTimeout(timer);
        timer = setTimeout(() => fail({ status: 502, message }), ms);
      };
      const send = (event) => controller.enqueue(encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`));
      const fail = (failure = rateLimit ?? assistantFailure ?? FAILED) => {
        if (done) return;
        log?.debug?.(LOG_TAG, `request failed: ${failure.status} ${failure.message}`);
        if (returned) {
          send({ type: "error", error: { type: "api_error", message: failure.message } });
          controller.close();
        } else {
          resolve(errorResponse(failure));
        }
        finish();
      };
      const onAbort = () => {
        if (returned) controller.error(abortError());
        else reject(abortError());
        finish();
      };
      signal?.addEventListener("abort", onAbort);

      const sse = new ReadableStream({
        start: (c) => { controller = c; },
        cancel: finish,
      });

      const onStreamEvent = (event) => {
        if (event.type === "error" || (event.type === "message_start" && started)) return fail();
        const block = event.content_block;
        if (event.type === "content_block_start" && block?.type === CLAUDE_BLOCK.TOOL_USE) {
          const { caller, ...rest } = block;
          if (rest.name.startsWith(TOOL_PREFIX)) rest.name = rest.name.slice(TOOL_PREFIX.length);
          event = { ...event, content_block: rest };
        }
        if (event.type === "message_start") message = { ...event.message, content: [] };
        started = true;
        arm(this.stallTimeoutMs, "Claude Code stopped answering");
        if (!stream) {
          collect(message, partialJson, event);
          if (event.type !== "message_stop") return;
          resolve(new Response(JSON.stringify(message), { status: 200, headers: { "Content-Type": "application/json" } }));
          return finish();
        }
        send(event);
        if (!returned) {
          returned = true;
          resolve(new Response(sse, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
        }
        if (event.type === "message_stop") {
          controller.close();
          finish();
        }
      };

      const onLine = (line) => {
        if (done) return;
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          return;
        }
        if (message?.type === "stream_event") {
          if (message.parent_tool_use_id != null || !message.event) return;
          // An unexpected event shape must fail this request, not crash the server.
          try {
            onStreamEvent(message.event);
          } catch {
            fail();
          }
        } else if (message?.type === "system" && message.subtype === "init") {
          if (JSON.stringify([...(message.tools ?? [])].sort()) !== expectedTools) {
            fail({ status: 502, message: "Claude Code did not load the request's tools" });
          }
        } else if (message?.type === "rate_limit_event" && message.rate_limit_info?.status === "rejected") {
          const { resetsAt } = message.rate_limit_info;
          rateLimit = { status: 429, message: USAGE_LIMIT, ...(resetsAt ? { resetsAtMs: resetsAt * 1000 } : {}) };
        } else if (message?.type === "assistant" && message.error) {
          assistantFailure = classify(message.error, message.api_error_status, body.model) ?? FAILED;
          if (!started || !stream) fail();
        } else if (message?.type === "result" && message.is_error) {
          fail(rateLimit ?? assistantFailure ?? classify(undefined, message.api_error_status, body.model) ?? FAILED);
        }
      };

      const start = async () => {
        const bin = this.findBinary();
        if (!bin) return fail({ status: 503, message: NOT_INSTALLED });
        const version = await getClaudeVersion(bin);
        if (done) return;
        if (!isSupportedVersion(version)) return fail({ status: 503, message: TOO_OLD });

        const cwd = path.join(getWritableDataDir(), "claude-code-cwd");
        fs.mkdirSync(cwd, { recursive: true });
        const input = buildCliInput(body, { cwd, version });
        expectedTools = JSON.stringify(input.tools.map((t) => TOOL_PREFIX + t.name).sort());

        dir = fs.mkdtempSync(path.join(os.tmpdir(), "momana-cc-"));
        const write = (name, data) => {
          const file = path.join(dir, name);
          fs.writeFileSync(file, data, { mode: 0o600 });
          return file;
        };
        const systemPrompt = write("system.txt", input.systemPrompt);
        const transcript = input.transcript.length
          ? write("history.jsonl", input.transcript.map((l) => `${JSON.stringify(l)}\n`).join(""))
          : null;
        let mcpConfig = null;
        if (input.tools.length) {
          const toolsFile = write("tools.json", JSON.stringify(input.tools));
          mcpConfig = write("mcp.json", JSON.stringify({
            mcpServers: { m: { type: "stdio", command: process.execPath, args: ["-e", MCP_SERVER_SOURCE, toolsFile] } },
          }));
        }

        child = spawnClaude(bin, buildArgs(input, { systemPrompt, transcript, mcpConfig }), { cwd });
        arm(this.firstEventTimeoutMs, "Claude Code did not answer in time");
        child.stderr.on("data", (chunk) => log?.debug?.(LOG_TAG, `stderr: ${chunk}`));
        createInterface({ input: child.stdout }).on("line", onLine);
        child.on("error", () => fail());
        // A surviving grandchild would hold stdout open and delay "close".
        child.on("exit", () => killClaude(child));
        child.on("close", () => fail());
        child.stdin.end(`${JSON.stringify(input.stdinMessage)}\n`);
      };

      start().catch((error) => {
        if (error instanceof ClaudeCodeRequestError) return fail({ status: 400, message: error.message });
        log?.debug?.(LOG_TAG, `could not start: ${error.code || error.name}`);
        fail();
      });
    });
  }
}

// Shared so repeated "Test" clicks stay within one process limit.
const testExecutor = new ClaudeCodeExecutor();

export async function testClaudeCodeConnection(executor = testExecutor) {
  const invalid = (error) => ({ valid: false, error });
  const bin = executor.findBinary();
  if (!bin) return invalid(NOT_INSTALLED);
  if (!isSupportedVersion(await getClaudeVersion(bin))) return invalid(TOO_OLD);
  if (!(await readSignIn(bin)).signedIn) return invalid(NOT_SIGNED_IN);

  const code = `MOMANA-${randomInt(1000, 10_000)}`;
  const id = "toolu_momana_test";
  const body = {
    messages: [
      { role: ROLE.USER, content: "Call get_code." },
      { role: ROLE.ASSISTANT, content: [{ type: CLAUDE_BLOCK.TOOL_USE, id, name: "get_code", input: {} }] },
      { role: ROLE.USER, content: [{ type: CLAUDE_BLOCK.TOOL_RESULT, tool_use_id: id, content: code }] },
      { role: ROLE.USER, content: "Reply with the code only." },
    ],
    tools: [{ name: "get_code", description: "Returns the code.", input_schema: { type: "object", properties: {} } }],
  };
  try {
    const { response } = await executor.execute({ model: TEST_MODEL, body, stream: false, signal: AbortSignal.timeout(TEST_TIMEOUT_MS) });
    const text = await response.text();
    if (!response.ok) return invalid(executor.parseError(response, text).message);
    const answer = JSON.parse(text).content.map((block) => block.text ?? "").join("");
    return answer.includes(code) ? { valid: true, error: null } : invalid("Claude Code did not read the resumed conversation");
  } catch {
    return invalid(FAILED.message);
  }
}
