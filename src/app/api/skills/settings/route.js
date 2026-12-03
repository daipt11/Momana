import { readJson, skillsRoute } from "@/lib/skills/api.js";
import { getSkillSettings, saveSkillSettings } from "@/lib/skills/service.js";

export const dynamic = "force-dynamic";

export const GET = skillsRoute(getSkillSettings);
export const PUT = skillsRoute(async (request) => saveSkillSettings(await readJson(request)));
