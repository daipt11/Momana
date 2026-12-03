import { readJson, skillsRoute } from "@/lib/skills/api.js";
import { adoptTargetSkill } from "@/lib/skills/service.js";

export const POST = skillsRoute(async (request, { params }) => {
  const { id } = await params;
  return adoptTargetSkill(id, await readJson(request));
});
