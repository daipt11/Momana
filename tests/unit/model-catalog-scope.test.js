import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The catalog reader takes its file path from DATA_DIR at import time, so the temp
// data dir has to be in place before the first import.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "9r-catalog-"));
process.env.DATA_DIR = dataDir;
const catalogFile = path.join(dataDir, "model-catalog.json");

let getCatalogModalities, invalidateCatalog, capabilities;

beforeAll(async () => {
  fs.writeFileSync(catalogFile, JSON.stringify({
    v: 2,
    models: { "gemini:glm-4.6v": { vision: true }, "google:glm-4.6v": { vision: true }, "kilo:efficient": { vision: true } },
    providers: {},
  }));
  ({ getCatalogModalities, invalidateCatalog } = await import("../../open-sse/providers/catalogOverride.js"));
  capabilities = await import("../../open-sse/providers/capabilities.js");
});

afterAll(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("model catalog", () => {
  it("does not hand a router mode another vendor's modalities", () => {
    // kilo's "efficient" is a real model; another gateway's "efficient" is a mode
    expect(getCatalogModalities("kilo", "kilo-auto/efficient")).toEqual({ vision: true });
    expect(getCatalogModalities("kilo-gateway", "kilo-auto/efficient")).toBeNull();
    expect(getCatalogModalities("qoder", "efficient")).toBeNull();
  });

  it("resolves a gateway the file was written for, and nobody else", () => {
    expect(getCatalogModalities("gemini", "glm-4.6v")).toEqual({ vision: true });
    expect(getCatalogModalities("google", "glm-4.6v")).toEqual({ vision: true });
    expect(getCatalogModalities("unrelated", "glm-4.6v")).toBeNull();
    expect(getCatalogModalities(undefined, "glm-4.6v")).toBeNull();
  });

  it("passes the gateway to the catalog reader when refining", () => {
    const seen = [];
    capabilities.setCatalogSource({
      getModalities: (provider) => {
        seen.push(provider);
        return provider === "gateway-a" ? { vision: true } : null;
      },
      getLimits: () => null,
    });
    try {
      // "*laguna*" resolves from the pattern table, so refine() runs
      expect(capabilities.getCapabilitiesForModel("gateway-a", "laguna-9-preview").vision).toBe(true);
      expect(capabilities.getCapabilitiesForModel("gateway-b", "laguna-9-preview").vision).toBe(false);
      expect(seen).toContain("gateway-a");
    } finally {
      capabilities.setCatalogSource(null);
    }
  });

  it("shares the installed source with every copy of the module", async () => {
    const source = {
      getModalities: (provider) => (provider === "gateway-a" ? { vision: true } : null),
      getLimits: () => null,
    };
    capabilities.setCatalogSource(source);
    try {
      // The server bundles this module into more than one chunk and the startup
      // hook only runs in one of them, so the slot has to be process-wide.
      expect(globalThis.__9rCatalogSource).toBe(source);
      const other = await import("../../open-sse/providers/capabilities.js?copy=2");
      expect(other.getCapabilitiesForModel).not.toBe(capabilities.getCapabilitiesForModel);
      // ...and that second copy resolves through the source it never installed
      expect(other.getCapabilitiesForModel("gateway-a", "laguna-9-preview").vision).toBe(true);
    } finally {
      capabilities.setCatalogSource(null);
    }
    expect(globalThis.__9rCatalogSource).toBeNull();
  });

  it("detaches the source from a copy that already resolved through it", async () => {
    capabilities.setCatalogSource({
      getModalities: (provider) => (provider === "gateway-a" ? { vision: true } : null),
      getLimits: () => null,
    });
    const other = await import("../../open-sse/providers/capabilities.js?copy=3");
    try {
      expect(other.getCapabilitiesForModel("gateway-a", "laguna-9-preview").vision).toBe(true);
    } finally {
      capabilities.setCatalogSource(null);
    }
    // the source may be reset; a copy that has read the
    // slot once must not keep serving the uninstalled reader
    expect(other.getCapabilitiesForModel("gateway-a", "laguna-9-preview").vision).toBe(false);
  });
});

describe("catalog schema", () => {
  it("ignores a file written before the keys were scoped", () => {
    const scoped = fs.readFileSync(catalogFile);
    // v1: flat model keys, which is exactly the shape that collided
    fs.writeFileSync(catalogFile, JSON.stringify({ v: 1, models: { "kimi-k3": { vision: true } }, providers: {} }));
    invalidateCatalog();
    expect(getCatalogModalities("kimi", "kimi-k3")).toBeNull();
    fs.writeFileSync(catalogFile, scoped);
    invalidateCatalog();
  });

});
