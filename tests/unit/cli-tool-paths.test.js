import { describe, it, expect } from "vitest";
import { normalizeCliToolPaths } from "@/lib/cliToolPaths.js";

describe("normalizeCliToolPaths", () => {
  it("keeps absolute and ~/ paths, drops empty overrides", () => {
    expect(normalizeCliToolPaths({ codex: " /srv/codex ", claude: "~/alt/.claude", hermes: "  " }))
      .toEqual({ codex: "/srv/codex", claude: "~/alt/.claude" });
  });

  it("rejects relative paths, unknown tools and non-strings", () => {
    expect(() => normalizeCliToolPaths({ codex: "relative/dir" })).toThrow("absolute");
    expect(() => normalizeCliToolPaths({ pi: "/tmp/pi" })).toThrow("Unknown CLI tool");
    expect(() => normalizeCliToolPaths({ codex: 42 })).toThrow("string");
    expect(() => normalizeCliToolPaths({ codex: "/tmp/a\0b" })).toThrow("Invalid path");
    expect(() => normalizeCliToolPaths(["x"])).toThrow("object");
    expect(() => normalizeCliToolPaths({ ["__proto__"]: "/x" })).toThrow();
  });
});
