// Tool names a translator renamed are restored to the caller's spelling on the way back.
import { describe, it, expect } from "vitest";

import { restoreToolNames } from "../../open-sse/translator/concerns/toolCall.js";
import { createPassthroughStreamWithLogger } from "../../open-sse/utils/stream.js";

async function drain(stream) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  return out;
}

async function runPassthrough({ toolNameMap, toolName = "read_client" }) {
  const chunk = {
    id: "chatcmpl-abc12345",
    object: "chat.completion.chunk",
    created: 1700000000,
    model: "m",
    choices: [{
      index: 0,
      delta: {
        tool_calls: [{
          index: 0,
          id: "call_1",
          type: "function",
          function: { name: toolName, arguments: "{\"filePath\":\"a.txt\"}" },
        }],
      },
      finish_reason: null,
    }],
  };
  const sse = `data: ${JSON.stringify(chunk)}\n\n` + "data: [DONE]\n\n";

  const stream = createPassthroughStreamWithLogger("openrouter", null, "m", "c1", null, null, null, toolNameMap);
  const writer = stream.writable.getWriter();
  const readPromise = drain(stream.readable);
  await writer.write(new TextEncoder().encode(sse));
  await writer.close();
  return readPromise;
}

describe("tool name restore on the passthrough path", () => {
  it("restores the caller's tool name in the passthrough stream", async () => {
    const out = await runPassthrough({ toolNameMap: new Map([["read_client", "read"]]) });

    expect(out).not.toContain("read_client");
    expect(out).toContain('"name":"read"');
  });

  it("leaves a tool name the map does not cover alone", async () => {
    const out = await runPassthrough({ toolNameMap: new Map(), toolName: "read_client" });

    // No map → nothing to restore; the chunk is forwarded as-is.
    expect(out).toContain("read_client");
  });

  it("forwards the chunk untouched when there is no rename map", async () => {
    const out = await runPassthrough({ toolNameMap: null, toolName: "read" });

    expect(out).toContain('"name":"read"');
  });
});

describe("restoreToolNames — response shapes", () => {
  const map = new Map([["bash", "Bash"], ["grep", "Grep"], ["read", "Read"]]);

  it("restores names in Claude content_block_start chunks", () => {
    const chunk = {
      type: "content_block_start",
      content_block: { type: "tool_use", name: "bash", id: "t1" },
    };
    const out = restoreToolNames(chunk, map);

    expect(out.content_block.name).toBe("Bash");
    expect(chunk.content_block.name).toBe("bash");
  });

  it("recursively restores streaming chunks inside arrays", () => {
    const chunks = [{
      choices: [{ delta: { tool_calls: [{ function: { name: "grep", arguments: "{}" } }] } }],
    }];
    const out = restoreToolNames(chunks, map);
    expect(out[0].choices[0].delta.tool_calls[0].function.name).toBe("Grep");
  });

  it("restores names in Claude non-streaming bodies", () => {
    const body = { type: "message", content: [{ type: "tool_use", name: "bash", input: {} }] };
    expect(restoreToolNames(body, map).content[0].name).toBe("Bash");
  });

  it("restores names in Chat Completions message and delta shapes", () => {
    const body = {
      choices: [
        { message: { tool_calls: [{ function: { name: "grep", arguments: "{}" } }] } },
        { delta: { tool_calls: [{ function: { name: "read", arguments: "{}" } }] } },
      ],
    };
    const out = restoreToolNames(body, map);

    expect(out.choices[0].message.tool_calls[0].function.name).toBe("Grep");
    expect(out.choices[1].delta.tool_calls[0].function.name).toBe("Read");
  });

  it("restores names in Responses final output items", () => {
    const body = { output: [{ type: "function_call", name: "bash", call_id: "c1" }] };
    expect(restoreToolNames(body, map).output[0].name).toBe("Bash");
  });

  it("restores names in Responses streaming output_item events", () => {
    const event = {
      type: "response.output_item.added",
      item: { type: "function_call", name: "read", call_id: "c1" },
    };
    expect(restoreToolNames(event, map).item.name).toBe("Read");
  });

  it("is a no-op without a map or with an empty map", () => {
    const body = { choices: [{ message: { tool_calls: [{ function: { name: "bash" } }] } }] };
    expect(restoreToolNames(body, null)).toBe(body);
    expect(restoreToolNames(body, new Map())).toBe(body);
  });

  it("leaves unknown tool names untouched", () => {
    const body = { output: [{ type: "function_call", name: "Edit" }] };
    expect(restoreToolNames(body, map).output[0].name).toBe("Edit");
  });
});
