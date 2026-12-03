import { readJson, skillsRoute } from "@/lib/skills/api.js";
import { checkUpdates } from "@/lib/skills/service.js";

export const POST = skillsRoute(async (request) => {
  const { names } = await readJson(request, { optional: true });
  return checkUpdates(names);
});
