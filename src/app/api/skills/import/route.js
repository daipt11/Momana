import { checkUploadFiles, invalidBody, readForm, readJson, skillsRoute } from "@/lib/skills/api.js";
import { importLibrarySkill } from "@/lib/skills/service.js";

export const POST = skillsRoute(async (request) => {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    const { fromPath, name } = await readJson(request);
    return importLibrarySkill({ fromPath, name });
  }

  const form = await readForm(request);
  const files = form.getAll("files");
  const relatives = form.getAll("relativePath");
  checkUploadFiles(files);
  if (!files.length || relatives.length !== files.length || relatives.some((path) => typeof path !== "string")) {
    throw invalidBody("Every uploaded file needs a relative path");
  }
  const uploads = await Promise.all(files.map(async (file, index) => ({
    path: relatives[index], data: Buffer.from(await file.arrayBuffer()),
  })));
  return importLibrarySkill({ name: form.get("name"), files: uploads });
}, 201);
