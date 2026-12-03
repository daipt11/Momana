import { skillsRoute } from "@/lib/skills/api.js";
import { browseRepo } from "@/lib/skills/service.js";

export const dynamic = "force-dynamic";

export const GET = skillsRoute(async (request) => browseRepo(new URL(request.url).searchParams.get("repo")));
