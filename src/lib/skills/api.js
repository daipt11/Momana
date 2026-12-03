import { NextResponse } from "next/server";
import { SkillsError } from "./errors.js";
import { assertSkillLimits, MAX_SKILL_BYTES } from "./library.js";

const NO_STORE = { "Cache-Control": "no-store" };

export function skillsErrorResponse(error) {
  if (error instanceof SkillsError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status, headers: NO_STORE });
  }
  console.error("[skills]", error?.name, error?.code, error?.stack?.split("\n").slice(1).join("\n"));
  return NextResponse.json({ error: "Internal error" }, { status: 500, headers: NO_STORE });
}

export function skillsRoute(handler, status = 200) {
  return async (request, context) => {
    try {
      const site = request?.headers.get("sec-fetch-site");
      if (site && !["same-origin", "none"].includes(site) && !["GET", "HEAD"].includes(request.method)) {
        throw new SkillsError("FORBIDDEN", "Skills changes require a same-origin request", 403);
      }
      return NextResponse.json(await handler(request, context), { status, headers: NO_STORE });
    } catch (error) {
      return skillsErrorResponse(error);
    }
  };
}

export function invalidBody(message = "Invalid request body") {
  return new SkillsError("INVALID_PATH", message);
}

async function readBody(request, limit) {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => {});
        throw new SkillsError("TOO_LARGE", "Request body is too large", 413);
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    reader.releaseLock();
  }
}

export async function readJson(request, { optional = false } = {}) {
  const body = await readBody(request, 7_000_000);
  if (optional && !body.length) return {};
  try {
    const value = JSON.parse(body.toString("utf8"));
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch {
    // Invalid JSON and non-object values have the same public error.
  }
  throw invalidBody();
}

export async function readForm(request) {
  const body = await readBody(request, MAX_SKILL_BYTES + 1_000_000);
  try {
    return await new Response(body, { headers: request.headers }).formData();
  } catch {
    throw invalidBody("Invalid multipart form");
  }
}

export function checkUploadFiles(files) {
  assertSkillLimits(files.length, 0);
  if (files.some((file) => !file || typeof file === "string")) throw invalidBody("Expected uploaded files");
  assertSkillLimits(files.length, files.reduce((bytes, file) => bytes + file.size, 0));
}
