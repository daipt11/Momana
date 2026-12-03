"use client";

import { useId, useRef, useState } from "react";
import { Badge, Button, Card, ConfirmModal, Input, SegmentedControl } from "@/shared/components";
import {
  AGENT_GLOBAL_HINT, AGENT_LIBRARY_WARNING, agentReadsLibrary, findTargetPreset,
  LOCK_WARNING, requestSkills, skillEndpoint, sortTargetsGlobalFirst,
} from "../skillsClient";
import SkillEditorDrawer from "./SkillEditorDrawer";
import SkillPreview, { SourceBadge } from "./SkillPreview";
import SkillsForm from "./SkillsForm";

const STATUS = {
  "up-to-date": ["Up to date", "success"],
  "update-available": ["Update available", "warning"],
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

const WARNING_BANNER = "flex items-center justify-between gap-3 rounded-xl border border-warning/25 bg-warning/10 px-4 py-2";
const MATRIX_LEGEND = [
  ["Linked", "bg-primary"],
  ["Unlinked", "border border-control-border bg-surface-3"],
  ["Conflict", "bg-danger"],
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

export default function LibraryTab({ overview, presets, busy, run, dialog, setDialog, onViewTargets, onAdopt }) {
  const [editor, setEditor] = useState("");
  const [selectedName, setSelectedName] = useState("");
  const [search, setSearch] = useState("");
  const firstRepair = useRef(null);
  const disabled = Boolean(busy);
  const skills = overview?.skills ?? [];
  const targets = sortTargetsGlobalFirst(overview?.targets ?? []);
  const activeSkill = skills.find(({ name }) => name === selectedName) ?? skills[0];
  const term = search.trim().toLowerCase();
  const matchingSkills = skills.filter(({ name, displayName }) =>
    name.toLowerCase().includes(term) || displayName.toLowerCase().includes(term));
  const brokenCount = targets.reduce((count, target) => count + target.broken.length, 0);
  const onlyBrokenTarget = brokenCount === 1 && targets.find(({ broken }) => broken.length > 0);
  const repairableSkill = skills.find((skill) => targets.some(({ id }) => skill.links[id] === "broken"));
  const repairableTarget = repairableSkill && targets.find(({ id }) => repairableSkill.links[id] === "broken");
  const targetNotes = targets.flatMap((target) => {
    const preset = findTargetPreset(presets, target);
    const readsLibrary = agentReadsLibrary(presets, target, overview.libraryDir);
    return preset?.note || preset?.readsAgentsDir ? [{ target, preset, readsLibrary }] : [];
  });
  const unmanagedSkills = targets.reduce((count, target) => count + target.unmanaged.filter(({ hasSkill }) => hasSkill).length, 0);
  const otherEntries = targets.some((target) => target.unmanaged.length > 0);
  const selected = dialog?.skill;
  const updating = dialog?.mode === "update";
  const forceUpdate = selected?.status === "modified+update-available";

  function toggle(target, skill, on) {
    return run("link", () => requestSkills("/link", { method: "POST", body: { targetId: target.id, name: skill.name, on } }),
      { success: on ? "Skill linked" : "Skill unlinked" });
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
  const [status, statusVariant] = STATUS[activeSkill?.status] ?? STATUS.unknown;

  return (
    <section aria-label="Library" className="flex min-w-0 flex-col gap-6">
      {brokenCount > 0 && (
        <div className={WARNING_BANNER}>
          <div className="flex min-w-0 items-start gap-2">
            <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[20px] text-warning">warning</span>
            <p role="status" className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
              <strong className="text-warning">{brokenCount} broken library {brokenCount === 1 ? "link" : "links"}</strong>
              <span className="min-w-0 wrap-anywhere text-text-muted">{onlyBrokenTarget
                ? `A symlink in ${onlyBrokenTarget.name} points to a missing directory.`
                : "Target symlinks point to missing directories."}</span>
            </p>
          </div>
          <Button type="button" size="sm" variant="secondary" className="shrink-0 border-warning/25! bg-warning/15! text-warning!"
            disabled={disabled} onClick={() => {
              if (!repairableTarget) onViewTargets();
              else if (brokenCount === 1) toggle(repairableTarget, repairableSkill, true);
              else firstRepair.current?.focus();
            }}>Fix</Button>
        </div>
      )}
      {otherEntries && (
        <div className={`${WARNING_BANNER} flex-wrap`}>
          <p className="flex items-start gap-2 text-sm text-warning">
            <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[18px]">warning</span>
            {unmanagedSkills ? `Unmanaged skills found in targets (${unmanagedSkills}).` : "Targets contain entries outside the skill library."}
          </p>
          <Button type="button" variant="secondary" size="sm" iconRight="arrow_forward" disabled={disabled} onClick={onViewTargets}>View targets</Button>
        </div>
      )}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[min(24%,15rem)_minmax(0,1fr)_min(32%,20rem)]">
        <div className="flex min-w-0 flex-col gap-2">
          <Input type="search" icon="search" aria-label="Search skills" placeholder="Search skills"
            inputClassName="h-9! bg-surface!" value={search} onChange={(event) => setSearch(event.target.value)} />
          {matchingSkills.length > 0 ? (
            <ul aria-label="Library skills" className="flex max-h-64 flex-col gap-1 overflow-y-auto p-0.5 lg:max-h-[65vh]">
              {matchingSkills.map((skill) => {
                const active = skill === activeSkill;
                return (
                  <li key={skill.name}>
                    <button type="button" aria-pressed={active} title={skill.name} onClick={() => setSelectedName(skill.name)}
                      className={`flex w-full cursor-pointer flex-col gap-1 rounded-xl border p-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary ${active
                        ? "border-primary/30 bg-primary/15" : "border-border-subtle bg-sidebar hover:bg-surface-2"}`}>
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className={`min-w-0 truncate text-sm font-medium ${active ? "text-primary-ink" : "text-text-main"}`}>
                          {skill.displayName}
                        </span>
                        {active && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary-ink" />}
                      </span>
                      <span className="flex flex-wrap gap-1">
                        <SourceBadge skill={skill} />
                        {skill.status.endsWith("update-available") && (
                          <Badge variant="warning" className="rounded-sm!">Update available</Badge>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : term && skills.length > 0 && <p role="status" className="p-2 text-sm text-text-muted">No matching skills.</p>}
        </div>

        <Card padding="none" className="min-w-0 p-4 xl:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="skill-links-heading" className="font-heading text-xl font-semibold">Skill links matrix</h2>
              <p className="mt-1 text-xs leading-relaxed text-text-muted">Toggle symlinks across agent registries and project workspaces.</p>
            </div>
            <ul aria-label="Link status legend" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-muted">
              {MATRIX_LEGEND.map(([label, color]) => (
                <li key={label} className="flex items-center gap-1">
                  <span aria-hidden="true" className={`size-3 rounded-sm ${color}`} />{label}
                </li>
              ))}
            </ul>
          </div>
          <div className="max-w-full overflow-x-auto rounded-lg [scroll-padding-inline-start:7rem] focus-visible:outline-2 focus-visible:outline-primary" tabIndex={0}
            role="region" aria-labelledby="skill-links-heading">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-xs">
                <tr>
                  <th scope="col" className="sticky left-0 z-10 w-24 min-w-24 bg-surface-2 px-2 py-3 text-left font-semibold uppercase tracking-wide text-text-muted">Skill</th>
                  {targets.map((target) => (
                    <th key={target.id} scope="col" className="min-w-12 px-1 py-3 font-medium">
                      <span className="block wrap-anywhere">{target.name}</span>
                      <span title={target.path} className="block w-0 min-w-full truncate font-mono text-[11px] font-normal text-text-muted">{target.path}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!overview && (
                  <tr><td className="px-2 py-5 text-text-muted"><p role="status">Loading skills…</p></td></tr>
                )}
                {overview && !skills.length && (
                  <tr><td colSpan={targets.length + 1} className="px-2 py-5 text-text-muted">
                    {overview.libraryExists ? "No skills in the library yet." : "Create or import a skill to start this library."}
                  </td></tr>
                )}
                {skills.map((skill) => (
                  <tr key={skill.name} className={skill === activeSkill ? "bg-primary/10" : "group even:bg-bg/50 hover:bg-surface-2"}>
                    <th scope="row" className={`sticky left-0 z-10 bg-surface px-2 py-3 text-left font-medium ${skill === activeSkill
                      ? "bg-linear-to-r from-primary/10 to-primary/10" : "group-even:bg-bg group-hover:bg-surface-2"}`}>
                      <button type="button" aria-pressed={skill === activeSkill} title={skill.name}
                        className={`cursor-pointer rounded-sm text-left wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-primary ${skill === activeSkill ? "text-primary-ink" : ""}`}
                        onClick={() => setSelectedName(skill.name)}>{skill.displayName}</button>
                    </th>
                    {targets.map((target) => {
                      const state = skill.links[target.id];
                      const entry = state === "conflict" && target.unmanaged.find(({ name }) => name === skill.name);
                      const linked = state === "linked";
                      return (
                        <td key={target.id} className="px-2 py-3 text-center">
                          {state === "conflict" ? (
                            entry?.hasSkill ? (
                              <Button type="button" variant="danger" size="xs" disabled={disabled}
                                aria-label={`Resolve ${skill.name} conflict in ${target.name}`}
                                onClick={() => onAdopt({ target, entry, inLibrary: true, libraryDir: overview.libraryDir })}>Conflict</Button>
                            ) : (
                              <span title="A non-skill entry occupies this name">
                                <Badge variant="error" className="rounded-sm!">Conflict</Badge>
                                <span className="sr-only">: A non-skill entry occupies this name</span>
                              </span>
                            )
                          ) : state === "broken" ? (
                            <Button type="button" size="xs" variant="secondary" className="border-warning/25! bg-warning/10! text-warning!" disabled={disabled}
                              ref={skill === repairableSkill && target === repairableTarget ? firstRepair : undefined}
                              aria-label={`Repair ${skill.name} in ${target.name}`}
                              onClick={() => toggle(target, skill, true)}>Repair</Button>
                          ) : (
                            <button type="button" role="checkbox" aria-checked={linked} aria-label={`Link ${skill.name} to ${target.name}`}
                              title={linked ? "Unlink skill" : "Link skill"} disabled={disabled} onClick={() => toggle(target, skill, !linked)}
                              className={`inline-flex size-6 cursor-pointer items-center justify-center rounded-sm border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${linked
                                ? "border-primary bg-primary text-on-primary hover:bg-primary-hover" : "border-control-border bg-surface-3 hover:border-primary-ink"}`}>
                              {linked && <span aria-hidden="true" className="material-symbols-outlined text-[16px]">check</span>}
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {targetNotes.length > 0 && (
            <details className="mt-3 text-xs text-text-muted">
              <summary className="cursor-pointer">
                Target notes
                {targetNotes.some(({ readsLibrary }) => readsLibrary) && <span className="ml-2 text-warning">Duplicate loading warning</span>}
              </summary>
              <ul className="mt-2 space-y-2">
                {targetNotes.map(({ target, preset, readsLibrary }) => (
                  <li key={target.id} className="wrap-anywhere">
                    <p className="font-medium text-text-main">{target.name}</p>
                    {preset.note && <p>{preset.note}</p>}
                    {readsLibrary ? <p className="text-warning">{AGENT_LIBRARY_WARNING}</p>
                      : preset.readsAgentsDir && <p>{AGENT_GLOBAL_HINT}</p>}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {overview && skills.length > 0 && !targets.length && (
            <p className="mt-3 text-sm text-text-muted">
              Add an agent or project in <button type="button" className="text-text-main underline underline-offset-2" onClick={onViewTargets}>Targets</button> to link library skills.
            </p>
          )}
        </Card>

        <SkillPreview key={activeSkill?.name} skill={activeSkill} revision={overview} disabled={disabled}
          onEdit={() => setEditor(activeSkill.name)}>
          {activeSkill && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <p className="w-full wrap-anywhere text-xs text-text-muted">
                Linked targets: {targets.filter(({ id }) => activeSkill.links[id] === "linked").map(({ name }) => name).join(", ") || "None"}
              </p>
              <div className="min-w-0">
                {activeSkill.source?.repo && <p className="mb-1 wrap-anywhere font-mono text-xs text-text-muted">{activeSkill.source.repo}</p>}
                <Badge variant={statusVariant} className="h-auto! rounded-sm! py-0.5">{status}</Badge>
              </div>
              <div className="flex flex-wrap">
                <Button type="button" size="sm" variant="ghost" icon="drive_file_rename_outline" title="Rename" aria-label={`Rename ${activeSkill.name}`}
                  disabled={disabled} onClick={() => setDialog({ mode: "rename", skill: activeSkill })} />
                {activeSkill.status.endsWith("update-available") && (
                  <Button type="button" size="sm" variant="ghost" icon="update" title="Update" aria-label={`Update ${activeSkill.name}`}
                    disabled={disabled} onClick={() => setDialog({ mode: "update", skill: activeSkill })} />
                )}
                <Button type="button" size="sm" variant="ghost" icon="delete" title="Delete" aria-label={`Delete ${activeSkill.name}`}
                  disabled={disabled} onClick={() => setDialog({ mode: "delete", skill: activeSkill })} />
              </div>
            </div>
          )}
        </SkillPreview>
      </div>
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
