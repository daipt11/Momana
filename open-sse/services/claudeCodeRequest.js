// Turns a Claude Messages body into the input of the local `claude` CLI. Pure, never mutates the body.
import { randomBytes, randomUUID } from "node:crypto";
import { CLAUDE_SYSTEM_PROMPT } from "../config/appConstants.js";
import { ROLE, CLAUDE_BLOCK } from "../translator/schema/index.js";

export const TOOL_PREFIX = "mcp__m__";
// Anthropic caps tool names at 64 characters, prefix included.
const MAX_TOOL_NAME = 64 - TOOL_PREFIX.length;

export class ClaudeCodeRequestError extends Error {}

// Both values become command-line arguments, so neither may look like a flag.
function argValue(value, label) {
  if (typeof value !== "string" || !/^[a-z0-9][\w.:[\]-]*$/i.test(value)) throw new ClaudeCodeRequestError(`claude-code received an invalid ${label}`);
  return value;
}

const toBlocks = (content) => (typeof content === "string" ? [{ type: CLAUDE_BLOCK.TEXT, text: content }] : content || []);

// Thinking signatures are placeholders added by Momana, so the CLI must not see them.
const cleanBlocks = (blocks) => blocks
  .filter((b) => b.type !== CLAUDE_BLOCK.THINKING && b.type !== CLAUDE_BLOCK.REDACTED_THINKING
    && !(b.type === CLAUDE_BLOCK.TEXT && !b.text))
  .map(({ cache_control, ...b }) => (Array.isArray(b.content) ? { ...b, content: cleanBlocks(b.content) } : b));

// The CLI rejects a call without a result and a result without a call, so keep only adjacent pairs.
function cleanMessages(messages) {
  const list = messages
    .map((m) => ({ role: m.role === ROLE.ASSISTANT ? ROLE.ASSISTANT : ROLE.USER, content: cleanBlocks(toBlocks(m.content)) }))
    .filter((m) => m.content.length);
  let calls = new Set();
  list.forEach((m, i) => {
    if (m.role === ROLE.ASSISTANT) {
      const next = list[i + 1];
      const answered = new Set((next?.role === ROLE.USER ? next.content : [])
        .filter((b) => b.type === CLAUDE_BLOCK.TOOL_RESULT).map((b) => b.tool_use_id));
      m.content = m.content
        .filter((b) => b.type !== CLAUDE_BLOCK.TOOL_USE || answered.has(b.id))
        .map((b) => (b.type === CLAUDE_BLOCK.TOOL_USE ? { ...b, name: TOOL_PREFIX + b.name } : b));
      calls = new Set(m.content.filter((b) => b.type === CLAUDE_BLOCK.TOOL_USE).map((b) => b.id));
    } else {
      m.content = m.content.filter((b) => b.type !== CLAUDE_BLOCK.TOOL_RESULT || calls.has(b.tool_use_id));
      calls = new Set();
    }
  });
  return list.filter((m) => m.content.length);
}

function buildTools({ tools, tool_choice }) {
  const choice = tool_choice?.type;
  if (choice === "none") return [];
  if (choice && choice !== "auto") throw new ClaudeCodeRequestError("claude-code cannot force a tool call (tool_choice)");
  return (tools || []).map((t) => {
    if (t.type && t.type !== "custom") throw new ClaudeCodeRequestError(`claude-code does not support the server tool ${t.type}`);
    if (t.name.length > MAX_TOOL_NAME) throw new ClaudeCodeRequestError(`claude-code tool names are limited to ${MAX_TOOL_NAME} characters: ${t.name}`);
    return { name: t.name, description: t.description || "", inputSchema: t.input_schema || { type: "object", properties: {} } };
  });
}

function transcriptLines(messages, { model, cwd, version }) {
  const sessionId = randomUUID();
  let parentUuid = null;
  return messages.map(({ role, content }) => {
    const uuid = randomUUID();
    const message = role === ROLE.ASSISTANT
      ? {
          id: `msg_${randomBytes(12).toString("hex")}`, type: "message", role, model, content,
          stop_reason: content.some((b) => b.type === CLAUDE_BLOCK.TOOL_USE) ? "tool_use" : "end_turn",
          stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
        }
      : { role, content };
    const line = { parentUuid, isSidechain: false, userType: "external", cwd, sessionId, version, type: role, uuid, timestamp: new Date().toISOString(), message };
    parentUuid = uuid;
    return line;
  });
}

export function buildCliInput(body, { cwd, version }) {
  const tools = buildTools(body);
  const history = cleanMessages(body.messages || []);
  const last = history.at(-1);
  let text = "Continue.";
  let prompt;
  if (last?.role === ROLE.USER) {
    if (last.content.some((b) => b.type === CLAUDE_BLOCK.TOOL_RESULT)) {
      // Without this line the CLI adds its own "No response requested." and the model apologizes for it.
      history.push({ role: ROLE.ASSISTANT, content: [{ type: CLAUDE_BLOCK.TEXT, text: "I have the tool results." }] });
      text = "Continue with my request using the tool results above.";
    } else prompt = history.pop().content;
  }
  prompt ??= [{ type: CLAUDE_BLOCK.TEXT, text }];

  return {
    model: argValue(body.model, "model"),
    effort: body.output_config?.effort ? argValue(body.output_config.effort, "effort") : null,
    // The CLI adds its own identity.
    systemPrompt: toBlocks(body.system).map((b) => b.text).filter((t) => t && t !== CLAUDE_SYSTEM_PROMPT).join("\n"),
    transcript: transcriptLines(history, { model: body.model, cwd, version }),
    stdinMessage: { type: "user", client_composed: true, parent_tool_use_id: null, message: { role: ROLE.USER, content: prompt } },
    tools,
  };
}
