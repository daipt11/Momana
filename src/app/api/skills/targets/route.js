import { readJson, skillsRoute } from "@/lib/skills/api.js";
import { forgetTarget, getTargets, registerTarget } from "@/lib/skills/service.js";

export const dynamic = "force-dynamic";

export const GET = skillsRoute(getTargets);
export const POST = skillsRoute(async (request) => registerTarget(await readJson(request)), 201);
export const DELETE = skillsRoute(async (request) => {
  const query = new URL(request.url).searchParams;
  return forgetTarget(query.get("id"), query.get("removeLinks") === "1");
});
