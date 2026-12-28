import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { buildQuickStart } from "@/app/(dashboard)/dashboard/endpoint/quickStart";

describe("buildQuickStart", () => {
  it("builds a command the shell reads back unchanged", () => {
    const args = { url: "http://h/v1", apiKey: "sk-a'b$(id)`x`", model: "combo'1" };
    const printed = execFileSync("sh", ["-c", `curl() { printf '%s\\n' "$@"; }\n${buildQuickStart(args)}`], { encoding: "utf8" });
    expect(printed).toContain(`Authorization: Bearer ${args.apiKey}`);
    expect(printed).toContain("http://h/v1/chat/completions");
    const body = printed.slice(printed.indexOf("{"));
    expect(JSON.parse(body).model).toBe(args.model);
  });

  it("uses placeholders when nothing is selected", () => {
    const text = buildQuickStart({ url: "http://h/v1" });
    expect(text).toContain("YOUR_API_KEY");
    expect(text).toContain("YOUR_MODEL");
  });
});
