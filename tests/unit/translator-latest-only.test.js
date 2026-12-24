import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLatestOnly } from "@/app/(dashboard)/dashboard/translator/latestOnly";

describe("createLatestOnly", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("runs once with the last value after the delay", async () => {
    const run = vi.fn(async (v) => v);
    const onResult = vi.fn();
    const latest = createLatestOnly(run, onResult, 500);
    latest.schedule("a");
    await vi.advanceTimersByTimeAsync(200);
    latest.schedule("b");
    await vi.advanceTimersByTimeAsync(200);
    latest.schedule("c");
    await vi.advanceTimersByTimeAsync(499);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run.mock.calls).toEqual([["c"]]);
    expect(onResult.mock.calls).toEqual([["c"]]);
  });

  it("drops an older result that resolves after a newer one", async () => {
    const resolve = {};
    const onResult = vi.fn();
    const latest = createLatestOnly((v) => new Promise((r) => { resolve[v] = r; }), onResult, 500);
    const older = latest.now("old");
    const newer = latest.now("new");
    resolve.new("NEW");
    resolve.old("OLD");
    expect(await newer).toBe("NEW");
    expect(await older).toBeUndefined();
    expect(onResult.mock.calls).toEqual([["NEW"]]);
  });

  it("cancel stops a pending timer and an in-flight result", async () => {
    let resolve;
    const run = vi.fn(() => new Promise((r) => { resolve = r; }));
    const onResult = vi.fn();
    const latest = createLatestOnly(run, onResult, 500);
    latest.schedule("pending");
    latest.cancel();
    await vi.advanceTimersByTimeAsync(1000);
    expect(run).not.toHaveBeenCalled();
    const flying = latest.now("x");
    latest.cancel();
    resolve("X");
    await flying;
    expect(onResult).not.toHaveBeenCalled();
  });

  it("ignores a rejected run", async () => {
    const onResult = vi.fn();
    const latest = createLatestOnly(async () => { throw new Error("nope"); }, onResult, 500);
    await expect(latest.now("x")).resolves.toBeUndefined();
    expect(onResult).not.toHaveBeenCalled();
  });
});
