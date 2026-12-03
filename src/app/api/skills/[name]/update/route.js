import { readJson, skillsRoute } from "@/lib/skills/api.js";
import { updateSkill } from "@/lib/skills/service.js";

export const POST = skillsRoute(async (request, { params }) => {
  const { name } = await params;
  return updateSkill(name, await readJson(request, { optional: true }));
});
