import { checkUploadFiles, invalidBody, readForm, readJson, skillsRoute } from "@/lib/skills/api.js";
import { deleteLibrarySkillFile, getLibrarySkillFiles, saveLibrarySkillFile } from "@/lib/skills/service.js";

export const dynamic = "force-dynamic";

export const GET = skillsRoute(async (request, { params }) => {
  const { name } = await params;
  return getLibrarySkillFiles(name, new URL(request.url).searchParams.get("path"));
});

export const PUT = skillsRoute(async (request, { params }) => {
  const { name } = await params;
  const { path, content } = await readJson(request);
  if (typeof content !== "string") throw invalidBody("File content must be text");
  return saveLibrarySkillFile(name, path, content);
});

export const DELETE = skillsRoute(async (request, { params }) => {
  const { name } = await params;
  return deleteLibrarySkillFile(name, new URL(request.url).searchParams.get("path"));
});

export const POST = skillsRoute(async (request, { params }) => {
  const { name } = await params;
  const form = await readForm(request);
  const file = form.get("file");
  checkUploadFiles([file]);
  return saveLibrarySkillFile(name, form.get("path"), Buffer.from(await file.arrayBuffer()));
});
