import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";

let tempDir;
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
});

it("masks sensitive request headers in files when request logging is enabled", async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-private-logs-"));
  vi.stubEnv("ENABLE_REQUEST_LOGS", "true");
  vi.spyOn(process, "cwd").mockReturnValue(tempDir);
  vi.resetModules();
  const { createRequestLogger } = await import("../../open-sse/utils/requestLogger.js");
  const logger = await createRequestLogger("openai", "openai", "test");
  const headers = { Authorization: "Bearer a-very-long-private-token", "X-API-Key": "sk-a-very-long-private-api-key", Cookie: "session=a-very-long-private-cookie", "Content-Type": "application/json" };
  logger.logClientRawRequest("/v1/chat", {}, headers);
  logger.logRawRequest({}, headers);
  logger.logTargetRequest("https://provider.test", headers, {});
  for (const name of ["1_req_client.json", "2_req_source.json", "4_req_target.json"]) {
    const logged = JSON.parse(fs.readFileSync(path.join(logger.sessionPath, name), "utf8"));
    expect(logged.headers["Content-Type"]).toBe("application/json");
    for (const key of ["Authorization", "X-API-Key", "Cookie"]) {
      expect(logged.headers[key]).not.toBe(headers[key]);
      expect(logged.headers[key]).toContain("...");
    }
  }
});
