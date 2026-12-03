"use client";

import { useState } from "react";
import { Badge, Button, Card, ConfirmModal, Input, Modal, Select } from "@/shared/components";
import {
  AGENT_GLOBAL_HINT, AGENT_LIBRARY_WARNING, agentReadsLibrary, findTargetPreset,
  requestSkills, sortTargetsGlobalFirst,
} from "../skillsClient";
import SkillsForm from "./SkillsForm";

const PROJECT_PATHS = [
  { value: ".claude/skills", label: ".claude/skills" },
  { value: ".agents/skills", label: ".agents/skills" },
  { value: "custom", label: "Custom subpath" },
];

function RegisterTarget({ project, busy, run, onClose }) {
  const [name, setName] = useState("");
  const [root, setRoot] = useState("");
  const [choice, setChoice] = useState(PROJECT_PATHS[0].value);
  const [custom, setCustom] = useState("");
  const subpath = choice === "custom" ? custom.trim() : choice;
  const invalidSubpath = project && (!subpath || subpath.split(/[\\/]/).some((part) => !part || part === ".." || part === "." || part.includes(":")));

  async function submit() {
    const path = project ? root.trim().replace(/[\\/]+$/, "") + "/" + subpath : root.trim();
    const result = await run("add-target", () => requestSkills("/targets", {
      method: "POST", body: { name: name.trim(), path, kind: project ? "project" : "agent" },
    }), { success: "Target added" });
    if (result) onClose();
  }

  return (
    <SkillsForm title={project ? "Add project" : "Add custom folder"} submitText="Add target" loading={busy === "add-target"}
      disabled={!name.trim() || !root.trim() || invalidSubpath} onClose={onClose} onSubmit={submit}>
      <Input label={project ? "Project name" : "Target name"} required value={name} onChange={(event) => setName(event.target.value)} />
      <Input label={project ? "Project root" : "Skills folder"} required placeholder={project ? "/path/to/project" : "/path/to/skills"}
        value={root} onChange={(event) => setRoot(event.target.value)} hint="Absolute path on the server" />
      {project && (
        <Select label="Skills subpath" options={PROJECT_PATHS} value={choice} onChange={(event) => setChoice(event.target.value)} />
      )}
      {project && choice === "custom" && (
        <Input label="Custom subpath" required value={custom} placeholder="tools/skills" onChange={(event) => setCustom(event.target.value)}
          error={custom.trim() && invalidSubpath ? "Enter a path relative to the project root." : undefined} />
      )}
    </SkillsForm>
  );
}

export function AdoptSkillModal({ target, entry, inLibrary, libraryDir, busy, run, onClose }) {
  const symlink = entry.kind === "symlink";
  const targetPath = entry.resolvedPath ?? `${target.path}/${entry.name}`;

  async function adopt(resolution) {
    const result = await run(resolution, () => requestSkills(`/targets/${encodeURIComponent(target.id)}/adopt`, {
      method: "POST", body: { name: entry.name, resolution },
    }), { success: "Skill linked to the library" });
    if (result) onClose();
  }

  if (!inLibrary) {
    return (
      <ConfirmModal isOpen title={`Import ${entry.name} from ${target.name}?`} variant="primary"
        confirmText="Import skill" loading={busy === "import"} onClose={() => { if (!busy) onClose(); }}
        onConfirm={() => adopt("import")}
        message={symlink
          ? "Momana will copy the skill into the library and replace the target symlink. The original folder stays in place."
          : "Momana will move the skill into the library and leave a symlink in this target."} />
    );
  }

  return (
    <Modal isOpen title={`Resolve conflict for ${entry.name}`} onClose={() => { if (!busy) onClose(); }}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={onClose}>Cancel</Button>
          <Button type="button" variant="secondary" disabled={Boolean(busy)} loading={busy === "keep-library"}
            onClick={() => adopt("keep-library")}>Keep library</Button>
          <Button type="button" disabled={Boolean(busy)} loading={busy === "keep-target"}
            onClick={() => adopt("keep-target")}>Keep target</Button>
        </div>
      }>
      <div className="space-y-4 text-sm text-text-muted">
        <div>
          <p className="font-medium text-text-main">Library copy</p>
          <p className="break-all font-mono text-xs">{libraryDir}/{entry.name}</p>
          <p className="mt-1">Keep library links this target to the current library copy. {symlink
            ? "The original target folder stays in place."
            : "The current target folder goes to backups."}</p>
        </div>
        <div>
          <p className="font-medium text-text-main">Target copy · {target.name}</p>
          <p className="break-all font-mono text-xs">{targetPath}</p>
          <p className="mt-1">Keep target {symlink ? "copies" : "moves"} this skill into the library and backs up the current library copy. All linked targets use the new copy.</p>
        </div>
      </div>
    </Modal>
  );
}

export default function TargetsTab({ overview, presets, busy, run, onAdopt }) {
  const [adding, setAdding] = useState("");
  const [removing, setRemoving] = useState(null);
  const [removeLinks, setRemoveLinks] = useState(false);
  const [unlinking, setUnlinking] = useState(null);
  const targets = sortTargetsGlobalFirst(overview?.targets ?? []);
  const skills = overview?.skills ?? [];
  const detected = presets.filter(({ available, added }) => available || added);
  const disabled = Boolean(busy);

  function addPreset(preset) {
    return run("preset-" + preset.id, () => requestSkills("/targets", {
      method: "POST", body: { name: preset.name, kind: "agent", agentId: preset.id, path: preset.path },
    }), { success: "Agent target added" });
  }

  function chooseTarget(target) {
    setRemoveLinks(false);
    setRemoving(target);
  }

  async function forgetTarget() {
    const query = new URLSearchParams({ id: removing.id, removeLinks: removeLinks ? "1" : "0" });
    const result = await run("forget-target", () => requestSkills("/targets?" + query, { method: "DELETE" }), { success: "Target removed" });
    if (result) setRemoving(null);
  }

  async function removeLink() {
    const result = await run("remove-link", () => requestSkills("/link", {
      method: "DELETE", body: { targetId: unlinking.target.id, name: unlinking.name },
    }), { success: "Symlink removed" });
    if (result) setUnlinking(null);
  }

  return (
    <section aria-label="Targets" className="flex min-w-0 flex-col gap-6">
      <Card title="Detected agents" padding="none" className="min-w-0 p-4 xl:p-6">
        {!detected.length ? (
          <p className="text-sm text-text-muted">{overview ? "No agent presets detected." : "Checking for agents…"}</p>
        ) : (
          <ul className="overflow-hidden rounded-lg bg-bg/65">
            {detected.map((preset) => {
              const target = targets.find(({ path }) => path === preset.path);
              return (
                <li key={preset.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 even:bg-surface-2/50">
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">{preset.name}</p>
                    <p className="break-all font-mono text-xs text-text-muted">{preset.path}</p>
                  </div>
                  {target ? (
                    <Button type="button" variant="ghost" disabled={disabled} onClick={() => chooseTarget(target)}
                      aria-label={`Remove ${preset.name} target`}>Remove</Button>
                  ) : (
                    <Button type="button" variant="secondary" disabled={disabled || !overview || preset.added}
                      loading={busy === "preset-" + preset.id} onClick={() => addPreset(preset)}
                      aria-label={`Add ${preset.name} target`}>{preset.added ? "Added" : "Add"}</Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-xl font-semibold">Registered targets</h2>
        <div className="flex flex-wrap gap-2">
          <Button type="button" icon="add" disabled={disabled || !overview} onClick={() => setAdding("project")}>Add project</Button>
          <Button type="button" variant="secondary" disabled={disabled || !overview} onClick={() => setAdding("custom")}>Add custom folder</Button>
        </div>
      </div>
      {!targets.length && overview && <Card padding="sm"><p className="text-sm text-text-muted">Add a target to link skills to an agent or project.</p></Card>}
      {targets.map((target) => {
        const preset = findTargetPreset(presets, target);
        const readsLibrary = agentReadsLibrary(presets, target, overview.libraryDir);
        const unmanaged = target.unmanaged.filter(({ hasSkill }) => hasSkill);
        const other = target.unmanaged.filter(({ hasSkill }) => !hasSkill);
        const broken = target.broken.filter((name) => !skills.some((skill) => skill.name === name));
        return (
          <Card key={target.id} padding="none" className="min-w-0 p-4 xl:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="break-words font-heading text-lg font-semibold">{target.name}</h3>
                  <Badge className="rounded-sm!">{target.kind === "project" ? "Project" : "Agent"}</Badge>
                </div>
                <p className="mt-1 break-all font-mono text-xs text-text-muted">{target.path}</p>
              </div>
              <Button type="button" variant="ghost" disabled={disabled} onClick={() => chooseTarget(target)}
                aria-label={`Remove registered target ${target.name}`}>Remove</Button>
            </div>
            {preset?.note && <p className="mt-2 text-xs text-text-muted">{preset.note}</p>}
            {readsLibrary ? (
              <p className="mt-3 text-sm text-warning">{AGENT_LIBRARY_WARNING}</p>
            ) : preset?.readsAgentsDir ? (
              <p className="mt-2 text-xs text-text-muted">{AGENT_GLOBAL_HINT}</p>
            ) : null}
            {!target.exists && <p className="mt-3 text-sm text-text-muted">This folder will be created when a skill is linked.</p>}
            {unmanaged.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-lg bg-bg/65">
                <h4 className="bg-surface-2 px-3 py-2 text-xs font-medium uppercase tracking-wide text-text-muted">Unmanaged skills</h4>
                <ul>
                  {unmanaged.map((entry) => {
                    const inLibrary = skills.some(({ name }) => name === entry.name);
                    const symlink = entry.kind === "symlink";
                    return (
                      <li key={entry.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 even:bg-surface-2/50">
                        <div className="min-w-0 text-sm">
                          <p className="break-all font-medium">{entry.name} {inLibrary && <Badge variant="error" className="rounded-sm!">Conflict</Badge>}</p>
                          {entry.resolvedPath && <p className="break-all font-mono text-xs text-text-muted">{entry.resolvedPath}</p>}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Button type="button" size="sm" variant="secondary" disabled={disabled}
                            onClick={() => onAdopt({ target, entry, inLibrary, libraryDir: overview.libraryDir })}>
                            {inLibrary ? "Resolve conflict" : "Import"}
                          </Button>
                          {symlink && <Button type="button" size="sm" variant="ghost" disabled={disabled}
                            onClick={() => setUnlinking({ target, name: entry.name })}>Remove link</Button>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {broken.length > 0 && (
              <div className="mt-4 rounded-xl border border-warning/25 bg-warning/10 p-4">
                <h4 className="flex items-center gap-2 text-sm font-semibold text-warning">
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">warning</span>
                  Broken library links
                </h4>
                <ul className="mt-1 divide-y divide-border-subtle">
                  {broken.map((name) => (
                    <li key={name} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span className="min-w-0 break-all">{name}</span>
                      <Button type="button" size="sm" variant="ghost" disabled={disabled}
                        onClick={() => setUnlinking({ target, name })}>Remove link</Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {other.length > 0 && (
              <details className="mt-4 border-t border-border pt-3 text-sm text-text-muted">
                <summary className="cursor-pointer">Other folders (not skills) · {other.length}</summary>
                <ul className="mt-2 space-y-1 pl-4">
                  {other.map((entry) => <li key={entry.name} className="break-all" title={entry.resolvedPath}>{entry.name}</li>)}
                </ul>
              </details>
            )}
          </Card>
        );
      })}
      {adding && <RegisterTarget project={adding === "project"} busy={busy} run={run} onClose={() => setAdding("")} />}
      {removing && (
        <ConfirmModal isOpen title={`Remove ${removing.name}?`} confirmText="Remove target" loading={busy === "forget-target"}
          onConfirm={forgetTarget} onClose={() => { if (!busy) setRemoving(null); }}
          message={
            <>
              <span className="block">Momana will forget this target. The folder and its links will stay in place by default.</span>
              <label className="mt-4 flex items-start gap-2">
                <input type="checkbox" className="mt-1 accent-brand-500" checked={removeLinks}
                  onChange={(event) => setRemoveLinks(event.target.checked)} />
                Also remove Momana links in this folder
              </label>
            </>
          } />
      )}
      {unlinking && (
        <ConfirmModal isOpen title={`Remove link for ${unlinking.name}?`} confirmText="Remove link" loading={busy === "remove-link"}
          onConfirm={removeLink} onClose={() => { if (!busy) setUnlinking(null); }}
          message={`This removes the symlink in ${unlinking.target.name}. The linked folder stays in place.`} />
      )}
    </section>
  );
}
