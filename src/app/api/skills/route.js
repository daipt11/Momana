import { readJson, skillsRoute } from "@/lib/skills/api.js";
import { createLibrarySkill, getOverview } from "@/lib/skills/service.js";

export const dynamic = "force-dynamic";

export const GET = skillsRoute(getOverview);
export const POST = skillsRoute(async (request) => createLibrarySkill(await readJson(request)), 201);
