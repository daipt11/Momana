import { readJson, skillsRoute } from "@/lib/skills/api.js";
import { removeTargetLink, toggleTargetLink } from "@/lib/skills/service.js";

export const POST = skillsRoute(async (request) => toggleTargetLink(await readJson(request)));
export const DELETE = skillsRoute(async (request) => removeTargetLink(await readJson(request)));
