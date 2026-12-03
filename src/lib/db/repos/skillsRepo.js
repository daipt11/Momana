import { randomUUID } from "node:crypto";
import { SkillsError } from "../../skills/errors.js";
import { getAdapter } from "../driver.js";
import { TABLES } from "../schema.js";

export async function listSkillTargets() {
  const db = await getAdapter();
  return db.all("SELECT * FROM skillTargets ORDER BY createdAt, id");
}

export async function addSkillTarget({ name, kind, agentId = null, path }) {
  const db = await getAdapter();
  const target = { id: randomUUID(), name, kind, agentId, path, createdAt: new Date().toISOString() };
  const { changes } = db.run(
    "INSERT INTO skillTargets(id, name, kind, agentId, path, createdAt) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(path) DO NOTHING",
    [target.id, name, kind, agentId, path, target.createdAt],
  );
  if (!changes) throw new SkillsError("EXISTS", "This target path is already registered", 409);
  return target;
}

export async function removeSkillTarget(id) {
  const db = await getAdapter();
  return db.run("DELETE FROM skillTargets WHERE id = ?", [id]).changes > 0;
}

export async function listSkillSources() {
  const db = await getAdapter();
  return db.all("SELECT * FROM skillSources");
}

export async function getSkillSource(name) {
  const db = await getAdapter();
  return db.get("SELECT * FROM skillSources WHERE name = ?", [name]) ?? null;
}

const sourceColumns = Object.keys(TABLES.skillSources.columns);

export async function upsertSkillSource(partial) {
  const db = await getAdapter();
  return db.transaction(() => {
    const existing = db.get("SELECT * FROM skillSources WHERE name = ?", [partial.name]);
    const values = sourceColumns.map((key) => partial[key] !== undefined ? partial[key] : existing?.[key] ?? null);
    db.run(
      `INSERT INTO skillSources (${sourceColumns.join(", ")}) VALUES (${sourceColumns.map(() => "?").join(", ")})
       ON CONFLICT(name) DO UPDATE SET ${sourceColumns.slice(1).map((key) => `${key} = excluded.${key}`).join(", ")}`,
      values,
    );
    return db.get("SELECT * FROM skillSources WHERE name = ?", [partial.name]);
  });
}

export async function deleteSkillSource(name) {
  const db = await getAdapter();
  db.run("DELETE FROM skillSources WHERE name = ?", [name]);
}

export async function renameSkillSource(from, to) {
  if (from === to) return;
  const db = await getAdapter();
  db.transaction(() => {
    db.run("DELETE FROM skillSources WHERE name = ?", [to]);
    db.run("UPDATE skillSources SET name = ? WHERE name = ?", [to, from]);
  });
}

export async function clearSkillSources() {
  const db = await getAdapter();
  db.run("DELETE FROM skillSources");
}

export async function getSkillSecret(key) {
  const db = await getAdapter();
  return db.get("SELECT value FROM skillSecrets WHERE key = ?", [key])?.value ?? null;
}

export async function setSkillSecret(key, value) {
  const db = await getAdapter();
  if (value === null) {
    db.run("DELETE FROM skillSecrets WHERE key = ?", [key]);
  } else {
    db.run("INSERT INTO skillSecrets(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value]);
  }
}
