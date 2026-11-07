import { describe, it, expect, vi } from "vitest";
import {
  CLI_TOOL_WHITELIST,
  seedAddedTools,
  removeTool,
} from "@/app/(dashboard)/dashboard/cli-tools/addedTools.js";

describe("CLI tools added list", () => {
  it("whitelist is exactly the 8 kept tools", () => {
    expect([...CLI_TOOL_WHITELIST].sort()).toEqual(
      ["claude", "codex", "cowork", "grok-build", "hermes", "openclaw", "opencode", "pi"]
    );
  });

  it("seedAddedTools picks configured whitelisted tools", () => {
    const statuses = {
      claude: { installed: true, has9Router: true },
      hermes: { installed: true, has9Router: true },
      codex: { installed: true, has9Router: false },
      droid: { installed: true, has9Router: true },
      pi: null,
    };
    expect(seedAddedTools(statuses).sort()).toEqual(["claude", "hermes"]);
  });

  it("remove resets configured tool first", async () => {
    const calls = [];
    const res = await removeTool("claude", ["claude", "hermes"], {
      getStatus: async () => ({ has9Router: true }),
      reset: async (id) => { calls.push(["reset", id]); },
      save: async (list) => { calls.push(["save", list]); },
    });
    expect(res).toEqual({ ok: true });
    expect(calls).toEqual([["reset", "claude"], ["save", ["hermes"]]]);
  });

  it("remove keeps tool when reset fails", async () => {
    const save = vi.fn();
    const res = await removeTool("claude", ["claude", "hermes"], {
      getStatus: async () => ({ has9Router: true }),
      reset: async () => { throw new Error("EACCES settings.json"); },
      save,
    });
    expect(res).toEqual({ ok: false, error: "EACCES settings.json" });
    expect(save).not.toHaveBeenCalled();
  });

  it("remove skips reset when not configured", async () => {
    const reset = vi.fn();
    const save = vi.fn();
    const res = await removeTool("codex", ["codex"], {
      getStatus: async () => ({ has9Router: false }),
      reset,
      save,
    });
    expect(res).toEqual({ ok: true });
    expect(reset).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith([]);
  });
});
