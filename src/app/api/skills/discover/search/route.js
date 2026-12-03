import { invalidBody, skillsRoute } from "@/lib/skills/api.js";
import { searchSkillsSh } from "@/lib/skills/remote.js";

export const dynamic = "force-dynamic";

export const GET = skillsRoute(async (request) => {
  const query = new URL(request.url).searchParams.get("q")?.trim();
  if (!query) return [];
  if (query.length > 512) throw invalidBody("Search query is too long");
  return searchSkillsSh(query);
});
