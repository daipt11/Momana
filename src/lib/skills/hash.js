import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

async function filePaths(dir, prefix = "") {
  const files = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const relative = prefix + entry.name;
    if (entry.isDirectory()) files.push(...await filePaths(path.join(dir, entry.name), relative + "/"));
    if (entry.isFile()) files.push(relative);
  }
  return files;
}

export async function hashSkillDir(dir) {
  const hash = createHash("sha256");
  for (const relative of (await filePaths(dir)).sort()) {
    hash.update(relative).update("\0").update(await fs.readFile(path.join(dir, relative))).update("\0");
  }
  return hash.digest("hex");
}
