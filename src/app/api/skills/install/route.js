import { readJson, skillsRoute } from "@/lib/skills/api.js";
import { installFromGithub } from "@/lib/skills/service.js";

export const POST = skillsRoute(async (request) => installFromGithub(await readJson(request)), 201);
