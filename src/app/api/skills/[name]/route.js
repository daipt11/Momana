import { readJson, skillsRoute } from "@/lib/skills/api.js";
import { deleteSkill, renameSkill } from "@/lib/skills/service.js";

export const PATCH = skillsRoute(async (request, { params }) => {
  const { name } = await params;
  const { to } = await readJson(request);
  return renameSkill(name, to);
});

export const DELETE = skillsRoute(async (request, { params }) => {
  const { name } = await params;
  return deleteSkill(name);
});
