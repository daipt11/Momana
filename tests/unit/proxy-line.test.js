import { describe, expect, it } from "vitest";
import { parseProxyList, resolveProxyUrl } from "@/app/(dashboard)/dashboard/proxy-pools/proxyLine.js";

describe("proxy lines", () => {
  it("reports real line numbers and never echoes credentials", () => {
    const { entries, errors } = parseProxyList("http://a:1\n\nbad:secret\nh:80:u:p@ss");
    expect(entries.map((e) => e.lineNumber)).toEqual([1, 4]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^Line 3: /);
    expect(errors[0]).not.toContain("secret");
  });
  it("uses its own reason when the URL parser rejects a line", () => {
    expect(parseProxyList("http://u:secret@").errors).toEqual(["Line 1: Invalid proxy URL"]);
  });
  it("keeps a full URL as typed and converts host:port:user:pass", () => {
    expect(resolveProxyUrl(" socks5://h:1080 ")).toBe("socks5://h:1080");
    expect(new URL(resolveProxyUrl("h:80:u:p@ss")).password).toBe("p%40ss");
    expect(() => resolveProxyUrl("h:80")).toThrow();
    expect(() => resolveProxyUrl("http://")).toThrow();
    expect(() => resolveProxyUrl("  ")).toThrow();
  });
});
