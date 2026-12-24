import { describe, expect, it } from "vitest";
import { getToolStatus } from "@/app/(dashboard)/dashboard/cli-tools/toolStatus.js";

describe("getToolStatus", () => {
  it.each([
    ["never scanned", undefined, {}, "Not scanned", "neutral", false],
    ["failed scan", { error: true }, {}, "Unknown", "neutral", false],
    ["not installed", { installed: false }, {}, "Not detected locally", "neutral", false],
    ["installed only", { installed: true }, {}, "Not configured", "warning", true],
    ["connected", { installed: true, hasMomana: true }, {}, "Connected", "success", true],
    ["guide tool", undefined, { configType: "guide" }, "Guide", "neutral", false],
  ])("%s", (_, status, tool, label, variant, primary) => {
    expect(getToolStatus(status, tool)).toEqual({ label, variant, primary });
  });
});
