// Upstreams that stream thinking as `reasoning` + `reasoning_details[]` instead of reasoning_content.
import { describe, expect, it } from "vitest";

import { createPassthroughStreamWithLogger } from "../../open-sse/utils/stream.js";
import { parseSSEToOpenAIResponse } from "../../open-sse/handlers/chatCore/sseToJsonHandler.js";

import "../translator/registerAll.js";

const MODEL = "mimo-v2.6-flash-free";

async function drain(stream) {
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of stream) {
    text += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

function sseStream(events) {
  const encoder = new TextEncoder();
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(body));
      controller.close();
    },
  });
}

function passthroughEvents(text) {
  return text
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l.slice(6).trim() !== "[DONE]")
    .map((l) => JSON.parse(l.slice(6)));
}

describe("reasoning aliases", () => {
  const aliasDelta = {
    id: "gen-1",
    object: "chat.completion.chunk",
    created: 1,
    model: MODEL,
    choices: [{ index: 0, finish_reason: null, delta: { role: "assistant", content: "", reasoning: "17*23 = 391", reasoning_details: [{ type: "reasoning.text", text: "17*23 = 391", index: 0 }] } }],
  };
  const answerDelta = {
    id: "gen-1",
    object: "chat.completion.chunk",
    created: 1,
    model: MODEL,
    choices: [{ index: 0, finish_reason: null, delta: { role: "assistant", content: "391" } }],
  };

  it("leaves other providers' deltas alone", async () => {
    const out = passthroughEvents(
      await drain(sseStream([aliasDelta]).pipeThrough(
        createPassthroughStreamWithLogger("groq", null, MODEL, null, null, null, null),
      )),
    );
    expect(out[0].choices[0].delta.reasoning_content).toBeUndefined();
    expect(out[0].choices[0].delta.reasoning).toBe("17*23 = 391");
  });

  it("aggregates alias reasoning for forced-stream JSON clients", () => {
    const raw = `data: ${JSON.stringify(aliasDelta)}\n\ndata: ${JSON.stringify(answerDelta)}\n\n`;
    const parsed = parseSSEToOpenAIResponse(raw, MODEL);
    expect(parsed.choices[0].message.reasoning_content).toBe("17*23 = 391");
    expect(parsed.choices[0].message.content).toBe("391");

    // Reasoning-only output (token cap hit before the answer) survives as well —
    // handleForcedSSEToJson strips reasoning_content only when content is non-empty.
    const reasoningOnly = parseSSEToOpenAIResponse(`data: ${JSON.stringify(aliasDelta)}\n\n`, MODEL);
    expect(reasoningOnly.choices[0].message.content).toBe("");
    expect(reasoningOnly.choices[0].message.reasoning_content).toBe("17*23 = 391");
  });
});
