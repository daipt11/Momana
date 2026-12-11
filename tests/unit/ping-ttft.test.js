// pingTtft: streaming time-to-first-token probe used by the latency combo's active mode.
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("@/lib/localDb", () => ({ getApiKeys: vi.fn(async () => [{ key: "sk-secret-test", isActive: true }]) }));
vi.mock("@/shared/utils/machineId", () => ({ getConsistentMachineId: vi.fn(async () => "cli-token") }));

const { pingTtft } = await import("../../src/app/api/models/test/ping.js");

const enc = new TextEncoder();
const frame = (delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`;

// Stream that emits the given chunks with a small gap and records when it is cancelled.
function streamResponse(chunks, { status = 200 } = {}) {
  let cancelled = false;
  const body = new ReadableStream({
    async start(controller) {
      for (const c of chunks) {
        await new Promise((r) => setTimeout(r, 5));
        if (cancelled) return;
        controller.enqueue(enc.encode(c));
      }
      if (!cancelled) controller.close();
    },
    cancel() { cancelled = true; },
  });
  const res = new Response(body, { status });
  return { res, wasCancelled: () => cancelled };
}

afterEach(() => vi.unstubAllGlobals());

describe("pingTtft", () => {
  it("sends a streaming 1024-token request with internal headers", async () => {
    const { res } = streamResponse([frame({ content: "Hi" })]);
    const fetchMock = vi.fn(async () => res);
    await pingTtft("p/m", "http://x", fetchMock);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://x/api/v1/chat/completions");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: "p/m", stream: true, max_tokens: 1024, messages: [{ role: "user", content: "hi" }] });
    expect(new Headers(init.headers).get("x-9r-model-test")).toBe("1");
  });

  it("ignores a role-only frame and times the first content frame, then aborts", async () => {
    const { res, wasCancelled } = streamResponse([frame({ role: "assistant" }), frame({ role: "assistant", content: "" }), frame({ content: "Hello" }), frame({ content: " more" })]);
    const t0 = Date.now();
    const out = await pingTtft("p/m", "http://x", async () => res);
    expect(out.ok).toBe(true);
    expect(out.latencyMs).toBeGreaterThanOrEqual(10); // had to wait past two role-only frames
    expect(out.latencyMs).toBeLessThanOrEqual(Date.now() - t0);
    await new Promise((r) => setTimeout(r, 20));
    expect(wasCancelled()).toBe(true);
  });

  it("counts a reasoning frame", async () => {
    const a = await pingTtft("p/m", "http://x", async () => streamResponse([frame({ role: "assistant" }), frame({ reasoning_content: "thinking" })]).res);
    const b = await pingTtft("p/m", "http://x", async () => streamResponse([frame({ reasoning: "thinking" })]).res);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
  });

  it("counts a tool_calls frame", async () => {
    const out = await pingTtft("p/m", "http://x", async () => streamResponse([frame({ tool_calls: [{ index: 0 }] })]).res);
    expect(out.ok).toBe(true);
  });

  it("fails on a non-2xx response without leaking the API key", async () => {
    const out = await pingTtft("p/m", "http://x", async () => new Response("bad gateway", { status: 502 }));
    expect(out.ok).toBe(false);
    expect(out.error).toContain("502");
    expect(JSON.stringify(out)).not.toContain("sk-secret-test");
  });

  it("fails on an empty stream and on a stream with only role frames", async () => {
    const empty = await pingTtft("p/m", "http://x", async () => streamResponse([]).res);
    const roleOnly = await pingTtft("p/m", "http://x", async () => streamResponse([frame({ role: "assistant" }), "data: [DONE]\n\n"]).res);
    expect(empty.ok).toBe(false);
    expect(roleOnly.ok).toBe(false);
  });

  it("returns ok:false when fetch rejects", async () => {
    const out = await pingTtft("p/m", "http://x", async () => { throw new Error("boom"); });
    expect(out).toMatchObject({ ok: false, error: "boom" });
  });
});
