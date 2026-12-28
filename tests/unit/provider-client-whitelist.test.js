import { expect, it, vi } from "vitest";

vi.mock("@/lib/localDb", () => ({
  getProviderConnections: async () => [
    { id: "builtin", provider: "openrouter", authType: "apikey", apiKey: "test-secret" },
    { id: "custom", provider: "openai-compatible-test", authType: "apikey", apiKey: "test-secret" },
    { id: "removed", provider: "codex", authType: "oauth", accessToken: "test-secret" },
  ],
}));
vi.mock("next/server", () => ({ NextResponse: { json: (body, init) => Response.json(body, init) } }));

it("lists retained and custom connections without quota eligibility or credentials", async () => {
  const { GET } = await import("@/app/api/providers/client/route.js");
  const response = await GET(new Request("http://localhost/api/providers/client"));
  const body = await response.json();
  expect(body.connections.map(c => c.id).sort()).toEqual(["builtin", "custom"]);
  expect(JSON.stringify(body)).not.toContain("test-secret");
});
