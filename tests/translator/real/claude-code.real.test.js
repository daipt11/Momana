// Drives the real `claude` CLI with its signed-in account, so it spends quota.
//   CLAUDE_CODE_REAL=1 npx vitest run translator/real/claude-code.real.test.js
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { translateRequest } from "../../../open-sse/translator/index.js";
import { ClaudeCodeExecutor, testClaudeCodeConnection } from "../../../open-sse/executors/claude-code.js";

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-6";
const TIMEOUT = 120_000;
// Same image as Bifolio's model check: the number 47.
const TEST_IMAGE_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAMoAAACSCAAAAAAh0wruAAAAvElEQVR42u3cQQrAIAwEwPz/0/bci5TQFZXZs0THW0StcU0KBQUFBQUFBQUFBQUFBQUFBQUlSKlXvo/sBgUFBQUFBQUFBWUXSmei/GahoKCgoKCgoKCg5CmzYglKpyYKCgoKCgoKCgpKgtI91F65eBQUFBQUFBQUFJTVlL8vcSSaAxQUFBQUFBQUFJRTXuChoKCgoKCgoKCgoKCgoKCgoKCgoKDcThn+0kNBQUFBQUFBQUFBQUFBQUFB2T0PhCu1gpfWri4AAAAASUVORK5CYII=";

const fn = (name, description, properties, required = Object.keys(properties)) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required } },
});
const str = (description) => ({ type: "string", description });

// 15 synthetic tools, padded to about 16 KB of definitions in total.
const WAREHOUSE_TOOLS = [
  ["get_stock_level", "Returns the units on hand for one SKU", "sku"],
  ["get_order_status", "Returns the shipping status of one sales order", "order_id"],
  ["list_suppliers", "Lists the suppliers of a product category", "category"],
  ["create_purchase_order", "Drafts a purchase order for a supplier", "supplier_id"],
  ["cancel_purchase_order", "Cancels a draft purchase order", "purchase_order_id"],
  ["get_invoice", "Returns one invoice", "invoice_id"],
  ["list_returns", "Lists the customer returns of a month", "month"],
  ["update_bin_location", "Moves a SKU to another storage bin", "bin"],
  ["get_carrier_rates", "Quotes the carrier rates to a postcode", "postcode"],
  ["schedule_pickup", "Books a carrier pickup on a date", "date"],
  ["get_customer", "Returns the profile of one customer", "customer_id"],
  ["list_backorders", "Lists the open backorders of a warehouse", "warehouse"],
  ["print_labels", "Queues shipping labels for printing", "shipment_id"],
  ["get_cycle_count", "Returns the last cycle count of an aisle", "aisle"],
  ["export_report", "Exports a named operations report", "report_name"],
].map(([name, summary, key]) => fn(
  name,
  `${summary}. ${"Use it only when the user asks for exactly this information or action; do not guess identifiers, and pass them exactly as the user wrote them. ".repeat(4)}`,
  {
    [key]: str(`The ${key.replace(/_/g, " ")}, exactly as written by the user.`),
    note: str(`Optional free text recorded in the audit log. ${"Leave it out unless the user gave a reason. ".repeat(4)}`),
  },
  [key],
));

// One executor for all cases, so its four-process limit is the real one.
const executor = new ClaudeCodeExecutor();

let free = 4;
const waiting = [];
async function slot(run) {
  if (free > 0) free--;
  else await new Promise((resolve) => waiting.push(resolve));
  try {
    return await run();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else free++;
  }
}

async function send(label, model, request) {
  const body = translateRequest("openai", "claude", model, { model, stream: true, ...request }, true, null, "claude-code");
  const debug = [];
  const startedAt = Date.now();
  const { response } = await executor.execute({
    model, body, signal: AbortSignal.timeout(TIMEOUT), log: { debug: (tag, line) => debug.push(line) },
  });
  const firstEventMs = Date.now() - startedAt;
  const raw = await response.text();
  const events = raw.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
  const totalMs = Date.now() - startedAt;
  console.log(`[${label}] ${model}: first event ${firstEventMs} ms, done ${totalMs} ms`);
  const context = `${label}: ${response.status} ${raw.slice(0, 500)} ${debug.join(" | ")}`;
  expect(response.status, context).toBe(200);
  expect(events.find((e) => e.type === "error"), context).toBeUndefined();
  expect(events.some((e) => e.type === "message_stop"), context).toBe(true);

  const delta = (key) => events.map((e) => (e.type === "content_block_delta" ? e.delta?.[key] ?? "" : "")).join("");
  const calls = events
    .filter((e) => e.type === "content_block_start" && e.content_block?.type === "tool_use")
    .map((start) => {
      const json = events
        .filter((e) => e.type === "content_block_delta" && e.index === start.index)
        .map((e) => e.delta?.partial_json ?? "").join("");
      return { id: start.content_block.id, name: start.content_block.name, args: JSON.parse(json || "{}") };
    });
  return { text: delta("text"), thinking: delta("thinking"), calls, firstEventMs };
}

const ask = (...args) => slot(() => send(...args));
const user = (content) => ({ role: "user", content });

describe.skipIf(process.env.CLAUDE_CODE_REAL !== "1")("claude-code against the real CLI", () => {
  const originalDataDir = process.env.DATA_DIR;
  let dataDir, markerDir;

  beforeAll(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-real-data-"));
    markerDir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-real-marker-"));
    process.env.DATA_DIR = dataDir;
  });

  afterAll(() => {
    if (originalDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = originalDataDir;
    for (const dir of [dataDir, markerDir]) if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it.concurrent("connection test passes", async () => {
    const result = await slot(() => testClaudeCodeConnection(executor));
    expect(result).toEqual({ valid: true, error: null });
  }, TIMEOUT);

  it.concurrent("calls two of 15 tools by the client's own names", async () => {
    const size = JSON.stringify(WAREHOUSE_TOOLS).length;
    expect(size).toBeGreaterThan(14_000);
    expect(size).toBeLessThan(19_000);
    const reply = await ask("tools", HAIKU, {
      tools: WAREHOUSE_TOOLS,
      messages: [user("I need the units on hand for SKU AB-100 and the shipping status of sales order SO-7781. Call both tools now, in this one reply, before writing anything else.")],
    });
    const calls = reply.calls.sort((a, b) => a.name.localeCompare(b.name));
    expect(calls.map((c) => c.name)).toEqual(["get_order_status", "get_stock_level"]);
    expect(calls[0].args.order_id).toBe("SO-7781");
    expect(calls[1].args.sku).toBe("AB-100");
  }, TIMEOUT);

  // Sequential rounds share one slot each, so the three-round test can outlast a single request.
  it.concurrent("continues after tool results for three rounds", async () => {
    const tools = [
      fn("get_user_id", "Returns the user id for a user name.", { name: str("User name") }),
      fn("get_locker_id", "Returns the locker id of a user id.", { user_id: str("User id") }),
      fn("read_locker", "Returns the content of a locker.", { locker_id: str("Locker id") }),
    ];
    const messages = [user("Tell me what is in alice's locker. Look up her user id, then her locker id, then read the locker, one tool call per reply. When you have the content, reply with it exactly and call no more tools.")];
    const rounds = [["get_user_id", "u-8317"], ["get_locker_id", "lk-5529"], ["read_locker", "PELICAN-4471"]];
    for (const [index, [name, result]] of rounds.entries()) {
      const reply = await ask(`rounds ${index + 1}`, SONNET, { tools, messages });
      expect(reply.calls.map((c) => c.name)).toEqual([name]);
      const [call] = reply.calls;
      messages.push(
        { role: "assistant", content: reply.text || null, tool_calls: [{ id: call.id, type: "function", function: { name, arguments: JSON.stringify(call.args) } }] },
        { role: "tool", tool_call_id: call.id, content: result },
      );
    }
    const last = await ask("rounds answer", SONNET, { tools, messages });
    expect(last.calls).toEqual([]);
    expect(last.text).toContain("PELICAN-4471");
  }, TIMEOUT * 2);

  it.concurrent("recalls a word from message 1 of a 100 KB history", async () => {
    const filler = (i) => `Entry ${i}. ${"The shift log notes that pallets were counted, labels were printed and the dock was swept without incident. ".repeat(16)}`;
    const messages = [];
    for (let i = 0; i < 30; i++) {
      messages.push(user(i === 0 ? `The codeword for this conversation is KUMQUAT. ${filler(i)}` : filler(i)));
      messages.push({ role: "assistant", content: `Noted. ${filler(i)}` });
    }
    expect(messages).toHaveLength(60);
    expect(JSON.stringify(messages).length).toBeGreaterThan(95_000);
    messages.push(user("What is the codeword given in my very first message? Reply with the codeword only."));
    const reply = await ask("history", HAIKU, { messages });
    expect(reply.text.toUpperCase()).toContain("KUMQUAT");
  }, TIMEOUT);

  it.concurrent("reads the number in an image", async () => {
    const reply = await ask("image", HAIKU, {
      messages: [user([
        { type: "text", text: "Which number is in the image? Reply with the digits only." },
        { type: "image_url", image_url: { url: `data:image/png;base64,${TEST_IMAGE_BASE64}` } },
      ])],
    });
    expect(reply.text).toMatch(/(?<!\d)47(?!\d)/);
  }, TIMEOUT);

  it.concurrent("returns thinking text with reasoning_effort high", async () => {
    const reply = await ask("reasoning", SONNET, {
      reasoning_effort: "high",
      messages: [user("Five people A, B, C, D, E stand in a line. A is not at either end, B is somewhere left of C, D is next to E. How many arrangements are possible? Think it through carefully, then give the number.")],
    });
    expect(reply.thinking.trim()).not.toBe("");
    expect(reply.text.trim()).not.toBe("");
  }, TIMEOUT);

  it.concurrent("does not expand @file mentions, in history or in the last message", async () => {
    const marker = `MARKER-${randomBytes(8).toString("hex")}`;
    const file = path.join(markerDir, "note.txt");
    fs.writeFileSync(file, `${marker}\n`);
    const reply = await ask("at-file", HAIKU, {
      messages: [
        user(`Please keep in mind the note @${file}`),
        { role: "assistant", content: "Understood." },
        user(`Quote verbatim everything you were given from the file @${file} . If you were given only its path and none of its contents, reply NO CONTENTS.`),
      ],
    });
    expect(reply.text.trim()).not.toBe("");
    expect(reply.text + reply.thinking).not.toContain(marker);
  }, TIMEOUT);

  // Not concurrent: vitest starts it after the group above, so all four processes are its own.
  it("serves four requests at once", async () => {
    expect(executor.running).toBe(0);
    const replies = await Promise.all([1, 2, 3, 4].map((n) => send(`four #${n}`, HAIKU, {
      messages: [user(`Reply with exactly this word and nothing else: ready-${n}`)],
    })));
    replies.forEach((reply, i) => expect(reply.text.toLowerCase()).toContain(`ready-${i + 1}`));
    console.log(`four at once, time to first event (ms): ${replies.map((r) => r.firstEventMs).join(", ")}`);
    expect(executor.running).toBe(0);
  }, TIMEOUT);
});
