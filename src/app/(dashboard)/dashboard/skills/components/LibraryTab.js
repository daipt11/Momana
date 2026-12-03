"use client";

import { useId, useState } from "react";
import { Badge, Button, Card, ConfirmModal, Input, SegmentedControl, Toggle } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import {
  AGENT_GLOBAL_HINT, AGENT_LIBRARY_WARNING, agentReadsLibrary, findTargetPreset,
  LOCK_WARNING, requestSkills, skillEndpoint, sortTargetsGlobalFirst,
} from "../skillsClient";
import SkillEditorDrawer from "./SkillEditorDrawer";
import SkillsForm from "./SkillsForm";

const STATUS = {
  "up-to-date": ["Up to date", "success"],
  "update-available": ["Update available", "info"],
  modified: ["Modified", "warning"],
  "modified+update-available": ["Modified + update available", "warning"],
  "source-missing": ["Source missing", "error"],
  untracked: ["Untracked", "neutral"],
  unknown: ["Not checked", "neutral"],
};

const IMPORT_MODES = [
  { value: "upload", label: "Upload folder" },
  { value: "path", label: "Server path" },
];

function LibraryForm({ mode, skill, busy, run, onClose, onEdit }) {
  const folderId = useId();
  const [name, setName] = useState(skill?.name ?? "");
  const [description, setDescription] = useState("");
  const [fromPath, setFromPath] = useState("");
  const [upload, setUpload] = useState([]);
  const [importMode, setImportMode] = useState("upload");
  const importing = mode === "import";
  const renaming = mode === "rename";
  const uploading = importing && importMode === "upload";
  const inferredName = uploading ? upload[0]?.webkitRelativePath.split("/")[0] : "";
  const title = importing ? "Import a skill" : renaming ? "Rename skill" : "New skill";
  const submitText = importing ? "Import skill" : renaming ? "Rename" : "Create skill";

  async function submit() {
    const trimmedName = name.trim();
    const result = await run(mode, () => {
      if (renaming) return requestSkills(skillEndpoint(skill.name), { method: "PATCH", body: { to: trimmedName } });
      if (!importing) return requestSkills("", { method: "POST", body: { name: trimmedName, description } });
      if (!uploading) return requestSkills("/import", { method: "POST", body: { fromPath: fromPath.trim(), name: trimmedName || undefined } });
      const body = new FormData();
      body.set("name", trimmedName || inferredName);
      for (const file of upload) {
        body.append("files", file);
        body.append("relativePath", file.webkitRelativePath.slice(file.webkitRelativePath.indexOf("/") + 1));
      }
      return requestSkills("/import", { method: "POST", body });
    }, { success: importing ? "Skill imported" : renaming ? "Skill renamed" : "Skill created" });
    if (result) {
      onClose();
      if (mode === "new") onEdit(result.name);
    }
  }

  return (
    <SkillsForm title={title} submitText={submitText} loading={busy === mode} onClose={onClose} onSubmit={submit}
      disabled={importing ? (uploading ? !inferredName : !fromPath.trim()) : !name.trim() || (renaming && name.trim() === skill.name)}>
      {importing && (
        <>
          <SegmentedControl className="self-start" options={IMPORT_MODES} value={importMode} onChange={setImportMode} />
          {uploading ? (
            <div>
              <label htmlFor={folderId} className="mb-1.5 block text-[13px] font-medium">Skill folder</label>
              <input id={folderId} type="file" webkitdirectory="" multiple required={!upload.length}
                className="block w-full min-w-0 text-sm text-text-muted file:mr-3 file:rounded-brand file:border file:border-border file:bg-surface-2 file:px-3 file:py-1.5 file:text-text-main"
                onChange={(event) => setUpload(Array.from(event.target.files ?? []))} />
              {upload.length > 0 && <p className="mt-1 text-xs text-text-muted break-all">{inferredName} · {upload.length} files</p>}
            </div>
          ) : (
            <Input label="Folder path on the server" placeholder="/path/to/skill" required value={fromPath}
              onChange={(event) => setFromPath(event.target.value)} />
          )}
        </>
      )}
      <Input label={importing ? "Library name (optional)" : "Skill name"} autoFocus={!importing} value={name}
        placeholder={inferredName || "my-skill"} maxLength={64} required={!importing}
        onChange={(event) => setName(event.target.value)} />
      {mode === "new" && <Input label="Description (optional)" value={description} onChange={(event) => setDescription(event.target.value)} />}
      {renaming && skill.lockTracked && <p className="text-sm text-warning">{LOCK_WARNING}</p>}
    </SkillsForm>
  );
}

export default function LibraryTab({ overview, presets, busy, run, refresh, onViewTargets, onAdopt }) {
  const [dialog, setDialog] = useState(null);
  const [editor, setEditor] = useState("");
  const disabled = Boolean(busy);
  const skills = overview?.skills ?? [];
  const targets = sortTargetsGlobalFirst(overview?.targets ?? []);
  const unmanagedSkills = targets.reduce((count, target) => count + target.unmanaged.filter(({ hasSkill }) => hasSkill).length, 0);
  const otherEntries = targets.some((target) => target.unmanaged.length > 0);
  const selected = dialog?.skill;
  const updating = dialog?.mode === "update";
  const forceUpdate = selected?.status === "modified+update-available";

  function toggle(target, skill, on) {
    return run("link", () => requestSkills("/link", { method: "POST", body: { targetId: target.id, name: skill.name, on } }),
      { success: on ? "Skill linked" : "Skill unlinked" });
  }

  async function checkUpdates() {
    const result = await run("check", () => requestSkills("/updates/check", { method: "POST" }));
    if (!result) return;
    const failures = result.filter(({ error }) => error);
    const notify = useNotificationStore.getState();
    if (failures.length) {
      const rateLimit = failures.some(({ error }) => error === "RATE_LIMIT");
      notify.error(rateLimit
        ? "GitHub rate limit reached. Add a GitHub token in Skills settings."
        : `Updates could not be checked for ${failures.map(({ name, error }) => `${name} (${error})`).join(", ")}.`);
    } else {
      notify.success(result.length ? `Checked ${result.length} ${result.length === 1 ? "skill" : "skills"}` : "No GitHub skills to check");
    }
  }

  async function confirmSkill() {
    const endpoint = skillEndpoint(selected.name);
    const result = await run(dialog.mode, () => updating
      ? requestSkills(endpoint + "/update", { method: "POST", body: { force: forceUpdate } })
      : requestSkills(endpoint, { method: "DELETE" }),
    { success: updating ? "Skill updated" : "Skill moved to backups" });
    if (result) setDialog(null);
  }

  const linkedTargets = selected
    ? targets.filter(({ id }) => ["linked", "broken"].includes(selected.links[id]))
    : [];

  return (
    <section aria-label="Library" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Skill library</h2>
          {overview && <p className="mt-1 break-all font-mono text-xs text-text-muted">{overview.libraryDir}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" icon="add" onClick={() => setDialog({ mode: "new" })} disabled={disabled || !overview}>New skill</Button>
          <Button type="button" icon="drive_folder_upload" variant="secondary" onClick={() => setDialog({ mode: "import" })}
            disabled={disabled || !overview}>Import</Button>
          <Button type="button" icon="update" variant="secondary" onClick={checkUpdates} loading={busy === "check"}
            disabled={disabled || !skills.some(({ source }) => source?.sourceType === "github")}>Check updates</Button>
          <Button type="button" icon="refresh" variant="ghost" onClick={() => run("refresh", refresh, { reload: false })}
            loading={busy === "refresh"} disabled={disabled}>Refresh</Button>
        </div>
      </div>
      {otherEntries && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-brand border border-border px-3 py-2">
          <p className="text-sm text-text-muted">
            {unmanagedSkills ? `Unmanaged skills found in targets (${unmanagedSkills}).` : "Targets contain entries outside the skill library."}
          </p>
          <Button type="button" variant="secondary" size="sm" iconRight="arrow_forward" disabled={disabled} onClick={onViewTargets}>View targets</Button>
        </div>
      )}
      <Card padding="none" className="min-w-0">
        <div className="max-w-full overflow-x-auto rounded-brand-lg focus-visible:outline-brand-500" tabIndex={0}
          role="region" aria-label="Skill links matrix">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-border text-xs text-text-muted">
              <tr>
                <th scope="col" className="sticky left-0 z-10 min-w-44 bg-surface px-4 py-3 font-medium sm:min-w-60">Skill</th>
                {targets.map((target) => {
                  const preset = findTargetPreset(presets, target);
                  const readsLibrary = agentReadsLibrary(presets, target, overview.libraryDir);
                  return (
                    <th key={target.id} scope="col" className="min-w-32 px-4 py-3 align-top font-medium" title={target.path}>
                      <span className="block max-w-52 break-words text-text-main">{target.name}</span>
                      {preset?.note && <p className="mt-1 w-44 font-normal text-text-muted">{preset.note}</p>}
                      {readsLibrary ? (
                        <p className="mt-1 w-40 font-normal text-warning">{AGENT_LIBRARY_WARNING}</p>
                      ) : preset?.readsAgentsDir ? (
                        <p className="mt-1 w-40 font-normal text-text-muted">{AGENT_GLOBAL_HINT}</p>
                      ) : null}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {!overview && (
                <tr><td className="px-4 py-5 text-text-muted"><p role="status">Loading skills…</p></td></tr>
              )}
              {overview && !skills.length && (
                <tr><td colSpan={targets.length + 1} className="px-4 py-5 text-text-muted">
                  {overview.libraryExists ? "No skills in the library yet." : "Create or import a skill to start this library."}
                </td></tr>
              )}
              {skills.map((skill) => {
                const [status, variant] = STATUS[skill.status] ?? STATUS.unknown;
                return (
                  <tr key={skill.name} className="group">
                    <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-3 align-top font-normal group-hover:bg-surface-2">
                      <div className="w-36 min-w-0 sm:w-52">
                        <span title={skill.name} className="block truncate font-medium">{skill.displayName}</span>
                        {skill.description && <span title={skill.description} className="block truncate text-xs text-text-muted">{skill.description}</span>}
                        <span className="mt-2 flex flex-wrap gap-1">
                          <Badge className="h-auto max-w-full break-all py-0.5 leading-tight">{skill.source?.repo || "local"}</Badge>
                          <Badge variant={variant} className="h-auto py-0.5 leading-tight">{status}</Badge>
                        </span>
                        <span className="mt-1.5 flex flex-wrap">
                          <Button type="button" size="xs" variant="ghost" icon="edit" title="Edit" aria-label={`Edit ${skill.name}`}
                            disabled={disabled} onClick={() => setEditor(skill.name)} />
                          <Button type="button" size="xs" variant="ghost" icon="drive_file_rename_outline" title="Rename" aria-label={`Rename ${skill.name}`}
                            disabled={disabled} onClick={() => setDialog({ mode: "rename", skill })} />
                          {skill.status.endsWith("update-available") && (
                            <Button type="button" size="xs" variant="ghost" icon="update" title="Update" aria-label={`Update ${skill.name}`}
                              disabled={disabled} onClick={() => setDialog({ mode: "update", skill })} />
                          )}
                          <Button type="button" size="xs" variant="ghost" icon="delete" title="Delete" aria-label={`Delete ${skill.name}`}
                            disabled={disabled} onClick={() => setDialog({ mode: "delete", skill })} />
                        </span>
                      </div>
                    </th>
                    {targets.map((target) => {
                      const state = skill.links[target.id];
                      const entry = state === "conflict" && target.unmanaged.find(({ name }) => name === skill.name);
                      return (
                        <td key={target.id} className="px-4 py-3 group-hover:bg-surface-2">
                          {state === "conflict" ? (
                            entry?.hasSkill ? (
                              <Button type="button" variant="ghost" size="sm" className="-ml-3" disabled={disabled}
                                aria-label={`Resolve ${skill.name} conflict in ${target.name}`}
                                onClick={() => onAdopt({ target, entry, inLibrary: true, libraryDir: overview.libraryDir })}>
                                <Badge variant="warning">Conflict</Badge>
                              </Button>
                            ) : <Badge variant="warning" title="A non-skill entry occupies this name">Conflict</Badge>
                          ) : state === "broken" ? (
                            <Button type="button" size="sm" variant="secondary" disabled={disabled}
                              aria-label={`Repair ${skill.name} in ${target.name}`}
                              onClick={() => toggle(target, skill, true)}>Repair</Button>
                          ) : (
                            <div role="group" aria-label={`${skill.name} in ${target.name}`}>
                              <Toggle checked={state === "linked"} disabled={disabled} onChange={(on) => toggle(target, skill, on)} />
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      {overview && skills.length > 0 && !targets.length && (
        <p className="text-sm text-text-muted">
          Add an agent or project in <button type="button" className="text-text-main underline underline-offset-2" onClick={onViewTargets}>Targets</button> to link library skills.
        </p>
      )}
      {dialog && ["new", "import", "rename"].includes(dialog.mode) && (
        <LibraryForm {...dialog} busy={busy} run={run} onClose={() => setDialog(null)} onEdit={setEditor} />
      )}
      {selected && ["update", "delete"].includes(dialog.mode) && (
        <ConfirmModal isOpen title={updating ? `Update ${selected.name}?` : `Delete ${selected.name}?`}
          onClose={() => { if (!busy) setDialog(null); }} onConfirm={confirmSkill}
          confirmText={updating ? "Update skill" : "Delete skill"} loading={busy === dialog.mode}
          message={
            <>
              <span className="block">{updating
                ? forceUpdate ? "This skill has local edits. Updating replaces the current folder and saves it to backups." : "The current version will be moved to backups before updating."
                : "The skill folder will be moved to backups."}</span>
              {!updating && <span className="mt-3 block break-words">{linkedTargets.length
                ? `Links will be removed from ${linkedTargets.map(({ name }) => name).join(", ")}.` : "This skill has no target links to remove."}</span>}
              {selected.lockTracked && <span className="mt-3 block text-warning">{LOCK_WARNING}</span>}
            </>
          } />
      )}
      {editor && <SkillEditorDrawer name={editor} busy={busy} run={run} onClose={() => setEditor("")} />}
    </section>
  );
}
