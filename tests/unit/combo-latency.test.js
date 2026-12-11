import { describe, it, expect, beforeEach } from "vitest";

import { orderByLatency, recordLatency, resetLatencyState } from "../../open-sse/services/latencyRouter.js";
import { handleComboChat } from "../../open-sse/services/combo.js";

const A = "teamsoclo/claude-sonnet-5.5";
const B = "teamsoclo/claude-sonnet-5-5";
const MODELS = [A, B];
const T0 = 1_000_000;
const pick = (opts = {}) => orderByLatency("sonnet", MODELS, { thresholdMs: 5000, now: T0, ...opts })[0];
const slow = (model, ms = 7000, now = T0) => { for (let i = 0; i < 3; i++) recordLatency(model, ms, now); };
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => resetLatencyState());

describe("latency strategy: passive", () => {
  it("stays on the first model while it is under the threshold or unmeasured", () => {
    expect(pick()).toBe(A);
    slow(A, 3000);
    expect(pick()).toBe(A);
  });

  it("ignores one slow outlier", () => {
    recordLatency(A, 2000, T0);
    recordLatency(A, 20000, T0);
    recordLatency(A, 2000, T0);
    expect(pick()).toBe(A);
  });

  it("sends one request to the unmeasured model, then switches when it is clearly faster", () => {
    slow(A);
    expect(pick()).toBe(B);
    recordLatency(B, 1500, T0);
    expect(pick()).toBe(B);
    expect(pick()).toBe(B); // B is now current and fast
  });

  it("sends only one probe at a time; concurrent requests stay on the current model", () => {
    slow(A);
    expect(pick()).toBe(B);
    expect(pick({ now: T0 + 1000 })).toBe(A);
    expect(pick({ now: T0 + 2000 })).toBe(A);
    expect(pick({ now: T0 + 61_000 })).toBe(B); // probe never reported: slot frees after the timeout
  });

  it("frees the probe slot as soon as the probe reports", () => {
    const C = "other/claude-sonnet-5.5";
    const models = [A, B, C];
    slow(A);
    expect(orderByLatency("sonnet", models, { thresholdMs: 5000, now: T0 })[0]).toBe(B);
    recordLatency(B, 9000, T0, "sonnet");
    expect(orderByLatency("sonnet", models, { thresholdMs: 5000, now: T0 })[0]).toBe(C);
  });

  it("does not switch when the other model is not at least 20% faster", () => {
    slow(A, 7000);
    recordLatency(B, 6000, T0);
    expect(pick()).toBe(A);
  });

  it("re-measures the other model after its number expires", () => {
    slow(A, 7000);
    recordLatency(B, 9000, T0);
    expect(pick()).toBe(A);
    const later = T0 + 6 * 60 * 1000;
    slow(A, 7000, later);
    expect(pick({ now: later })).toBe(B);
  });

  it("keeps the remaining members as error fallback", () => {
    slow(A);
    expect(orderByLatency("sonnet", MODELS, { thresholdMs: 5000, now: T0 })).toEqual([B, A]);
  });
});

describe("latency strategy: active", () => {
  it("pings every model in the background without holding the request, then switches on the result", async () => {
    const now = Date.now();
    slow(A, 7000, now);
    const probed = [];
    const probe = async (m) => { probed.push(m); return { ok: true, latencyMs: m === A ? 3000 : 800 }; };
    expect(pick({ mode: "active", probe, now })).toBe(A);
    await tick();
    expect(probed.sort()).toEqual([...MODELS].sort());
    expect(pick({ mode: "active", probe, now })).toBe(B);
  });

  it("does not ping again within the cooldown", async () => {
    const now = Date.now();
    slow(A, 7000, now);
    let calls = 0;
    const probe = async () => { calls++; return { ok: true, latencyMs: 1000 }; };
    pick({ mode: "active", probe, now });
    await tick();
    pick({ mode: "active", probe, now });
    await tick();
    expect(calls).toBe(2); // one round, both models
  });

  it("treats a failed ping as unusable", async () => {
    const now = Date.now();
    slow(A, 7000, now);
    const probe = async (m) => (m === A ? { ok: true, latencyMs: 3000 } : { ok: false, latencyMs: 100 });
    pick({ mode: "active", probe, now });
    await tick();
    expect(pick({ mode: "active", probe, now })).toBe(A);
  });
});

describe("latency strategy: probe backoff", () => {
  const MIN = 60_000;
  it("waits 2, 4, 8, 16 then 30 minutes between rounds that end without a switch", async () => {
    let now = Date.now();
    const probed = [];
    const probe = async (m) => { probed.push(m); return { ok: true, latencyMs: 3000 }; }; // equal: never switches
    const round = async (at) => { slow(A, 7000, at); const before = probed.length; pick({ mode: "active", probe, now: at }); await tick(); return probed.length - before; };
    expect(await round(now)).toBe(2);
    for (const wait of [2, 4, 8, 16, 30, 30]) {
      expect(await round(now + wait * MIN - 1)).toBe(0);
      now += wait * MIN;
      expect(await round(now)).toBe(2);
    }
  });

  it("resets the backoff when the current model is back under the threshold", async () => {
    const now = Date.now();
    const probe = async () => ({ ok: true, latencyMs: 3000 });
    slow(A, 7000, now);
    pick({ mode: "active", probe, now });
    await tick();
    let at = now + 2 * MIN;
    slow(A, 7000, at);
    pick({ mode: "active", probe, now: at }); // second round: next wait is 4 min
    await tick();
    at += 1000;
    slow(A, 1000, at); // recovered
    pick({ mode: "active", probe, now: at });
    at += 2 * MIN;
    slow(A, 7000, at);
    let calls = 0;
    pick({ mode: "active", probe: async () => { calls++; return { ok: true, latencyMs: 3000 }; }, now: at });
    await tick();
    expect(calls).toBe(2); // base 2 min wait again, not 4
  });

  it("resets the backoff on a switch", async () => {
    const now = Date.now();
    slow(A, 7000, now);
    const probe = async (m) => ({ ok: true, latencyMs: m === A ? 3000 : 800 });
    pick({ mode: "active", probe, now });
    await tick();
    expect(pick({ mode: "active", probe, now })).toBe(B);
    // B turns slow and A is faster: after a switch the wait is the base 2 min
    const at = now + 2 * MIN;
    slow(B, 7000, at);
    let calls = 0;
    pick({ mode: "active", probe: async () => { calls++; return { ok: true, latencyMs: 3000 }; }, now: at });
    await tick();
    expect(calls).toBe(2);
  });
});

describe("latency strategy: warm-up skip", () => {
  it("drops exactly one sample for the model after a real switch", async () => {
    const now = Date.now();
    slow(A, 7000, now);
    const probe = async (m) => ({ ok: true, latencyMs: m === A ? 3000 : 800 });
    pick({ mode: "active", probe, now });
    await tick();
    expect(pick({ mode: "active", probe, now })).toBe(B); // real switch
    recordLatency(B, 9000, now, "sonnet"); // cold first request: dropped
    recordLatency(B, 900, now, "sonnet");
    recordLatency(B, 900, now, "sonnet");
    recordLatency(B, 900, now, "sonnet");
    slow(A, 7000, now);
    // B's samples are 900 x3: the 9000 never counted, so B is not slow
    expect(pick({ mode: "active", now })).toBe(B);
  });

  it("does not skip passive probe requests", () => {
    slow(A);
    expect(pick()).toBe(B); // unmeasured B gets a probe request, not a switch
    recordLatency(B, 9000, T0, "sonnet");
    recordLatency(B, 9000, T0, "sonnet");
    recordLatency(B, 9000, T0, "sonnet");
    // all three counted: B is measured slow (9000 > 7000 * 0.8) so A stays current
    expect(pick()).toBe(A);
  });

  it("does not skip when no combo name is passed", () => {
    recordLatency(A, 7000, T0);
    recordLatency(A, 7000, T0);
    recordLatency(A, 7000, T0);
    expect(pick()).toBe(B);
    slow(B, 100);
    expect(orderByLatency("sonnet", MODELS, { thresholdMs: 5000, now: T0 })[0]).toBe(B);
  });
});

describe("handleComboChat with latency strategy", () => {
  const log = { info() {}, warn() {}, debug() {} };
  const json = () => new Response(JSON.stringify({ choices: [{ message: { content: "ok" }, finish_reason: "stop" }] }), {
    status: 200, headers: { "content-type": "application/json" },
  });

  it("records the response time and routes the next request by it", async () => {
    const seen = [];
    const handleSingleModel = async (_b, m) => {
      seen.push(m);
      if (m === A) await new Promise((r) => setTimeout(r, 30));
      return json();
    };
    const run = () => handleComboChat({
      body: { messages: [{ role: "user", content: "hi" }] },
      models: MODELS, handleSingleModel, log, comboName: "sonnet", comboStrategy: "latency",
      latency: { thresholdMs: 10 },
    });
    await run(); // A measured slow (> 10ms)
    await run(); // B unmeasured → measured with this request
    await run(); // B clearly faster → current
    await run();
    expect(seen).toEqual([A, B, B, B]);
  });
});
