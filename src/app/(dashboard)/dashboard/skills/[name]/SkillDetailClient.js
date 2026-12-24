"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmModal, Input } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import { parseFrontmatter } from "@/lib/skills/frontmatter";
import { renderSkillMarkdown } from "../skillMarkdown";
import { AgentBadge, LOCK_WARNING, requestSkills, skillEndpoint } from "../skillsClient";
import SkillEditorDrawer from "../components/SkillEditorDrawer";
import SkillsForm from "../components/SkillsForm";

const MAIN_FILE = "SKILL.md";
const MARKDOWN_STYLES = "[&_h1]:mt-5 [&_h1]:mb-3 [&_h1]:font-heading [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:text-text-main"
  + " [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:font-heading [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-text-main"
  + " [&_h3]:mt-4 [&_h3]:mb-2 [&_h3]:font-semibold [&_h3]:text-text-main [&_p]:my-2 [&_pre]:overflow-auto"
  + " [&_pre]:rounded-sm [&_pre]:bg-surface [&_pre]:p-2 [&_code]:font-mono [&_code]:text-xs [&_code]:text-primary-ink"
  + " [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
  + " [&_td]:border [&_td]:border-border [&_td]:p-1 [&_th]:border [&_th]:border-border [&_th]:bg-surface-2 [&_th]:p-1";

export default function SkillDetailClient({ skill, targets = [] }) {
  const [files, setFiles] = useState(null);
  const [selection, setSelection] = useState({ path: MAIN_FILE });
  const [fileContent, setFileContent] = useState(null);
  const [editor, setEditor] = useState(false);
  const [revision, setRevision] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState("");
  const router = useRouter();
  const path = selection.path;
  const endpoint = skillEndpoint(skill.name) + "/files";
  const updating = dialog === "update";
  const forceUpdate = skill.status === "modified+update-available";
  const linkedTargets = targets.filter(({ id }) => ["linked", "broken"].includes(skill.links[id]));

  async function run(key, operation, { success } = {}) {
    if (busy) return null;
    setBusy(key);
    try {
      const result = await operation();
      if (success) useNotificationStore.getState().success(success);
      return result;
    } catch (error) {
      useNotificationStore.getState().error(error.message);
      return null;
    } finally {
      setBusy("");
    }
  }

  async function confirmSkill() {
    const result = await run(dialog, () => updating
      ? requestSkills(skillEndpoint(skill.name) + "/update", { method: "POST", body: { force: forceUpdate } })
      : requestSkills(skillEndpoint(skill.name), { method: "DELETE" }),
    { success: updating ? "Skill updated" : "Skill moved to backups" });
    if (result) router.push("/dashboard/skills");
  }

  useEffect(() => {
    const controller = new AbortController();
    requestSkills(endpoint, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setFiles(result); })
      .catch(() => { if (!controller.signal.aborted) setFiles(null); });
    return () => controller.abort();
  }, [endpoint, revision]);

  useEffect(() => {
    const entry = files?.find((candidate) => candidate.path === path);
    if (!entry || entry.isDir || entry.isSymlink) return;
    const controller = new AbortController();
    requestSkills(endpoint + "?" + new URLSearchParams({ path }), { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setFileContent({ ...result, path }); })
      .catch(() => { if (!controller.signal.aborted) setFileContent({ error: true, path }); });
    return () => controller.abort();
  }, [endpoint, path, files, revision]);

  const entry = files?.find((candidate) => candidate.path === path);
  const html = useMemo(() => {
    if (typeof fileContent?.content !== "string" || fileContent.path !== path) return "";
    const { body } = parseFrontmatter(fileContent.content);
    return body.trim() ? renderSkillMarkdown(body) : "";
  }, [fileContent, path]);

  function select(next) {
    setSelection(next);
    setFileContent(null);
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/dashboard/skills" className="shrink-0 text-sm text-text-muted hover:text-text-main">← Skills</Link>
        <h1 className="min-w-0 wrap-anywhere font-heading text-2xl font-semibold">{skill.displayName}</h1>
        <AgentBadge skill={skill} />
        {skill.status.endsWith("update-available") && (
          <Button type="button" size="sm" variant="secondary" icon="update" loading={busy === "update"} disabled={Boolean(busy)}
            onClick={() => setDialog("update")}>Update</Button>
        )}
        <Button type="button" size="sm" variant="ghost" icon="drive_file_rename_outline" title="Rename" aria-label={`Rename ${skill.name}`}
          disabled={Boolean(busy)} onClick={() => setDialog("rename")} />
        <Button type="button" size="sm" variant="ghost" icon="delete" title="Delete" aria-label={`Delete ${skill.name}`}
          disabled={Boolean(busy)} onClick={() => setDialog("delete")} />
      </div>
      {skill.description && <p className="wrap-anywhere text-sm leading-relaxed text-text-muted">{skill.description}</p>}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <aside aria-label="Skill files" className="min-w-0 rounded-xl border border-border bg-bg p-2">
        <div className="mb-1 flex items-center justify-between px-2 py-1">
          <h2 className="text-xs font-medium uppercase tracking-wider text-text-muted">Files</h2>
          <Button type="button" size="sm" variant="ghost" icon="edit" onClick={() => setEditor(true)}>Edit</Button>
        </div>
        {files ? (
          <ul>
            {files.map((candidate) => (
              <li key={candidate.path}>
                <button type="button" aria-current={candidate.path === path ? "true" : undefined} title={candidate.path}
                  disabled={candidate.isDir}
                  className={`flex w-full items-start gap-1.5 rounded-sm p-1.5 text-left font-mono text-xs wrap-anywhere transition-colors ${candidate.isDir ? "cursor-default text-text-muted" : "cursor-pointer hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary"} ${candidate.path === path ? "bg-primary/15 text-primary-ink" : ""}`}
                  onClick={() => { if (!candidate.isDir && candidate.path !== path) select(candidate); }}>
                  <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[15px]">
                    {candidate.isDir ? "folder" : candidate.isSymlink ? "link" : "description"}
                  </span>
                  <span className="min-w-0">{candidate.path}{candidate.isDir ? "/" : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-2 text-xs text-text-muted" role="status">Loading files…</p>
        )}
      </aside>
      <section aria-label="Skill content" className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Link href="/dashboard/skills" className="shrink-0 text-sm text-text-muted hover:text-text-main">← Skills</Link>
          <h1 className="min-w-0 wrap-anywhere font-heading text-2xl font-semibold">{skill.displayName}</h1>
          <AgentBadge skill={skill} />
        </div>
        {skill.description && <p className="mb-4 wrap-anywhere text-sm leading-relaxed text-text-muted">{skill.description}</p>}
        {selection.symlink ? (
          <div className="rounded-xl border border-border bg-surface p-4 text-sm text-text-muted">
            Symlink ({(selection.size ?? 0).toLocaleString()} bytes). Edit the source file to change its contents.
          </div>
        ) : entry && (entry.isDir || entry.isSymlink) ? (
          <div className="rounded-xl border border-border bg-surface p-4 text-sm text-text-muted">Select a file to read it.</div>
        ) : html ? (
          <div className={`min-w-0 rounded-xl border border-border bg-surface p-4 wrap-anywhere text-sm leading-relaxed text-text-muted ${MARKDOWN_STYLES}`}
            dangerouslySetInnerHTML={{ __html: html }} />
        ) : fileContent?.path === path ? (
          <div className="min-w-0 rounded-xl border border-border bg-surface p-4">
            {fileContent.error ? <p className="text-sm text-text-muted" role="alert">Could not load this file.</p>
              : fileContent.tooLarge ? <p className="text-sm text-text-muted">File exceeds the editor limit.</p>
              : fileContent.binary ? <p className="text-sm text-text-muted">Binary file.</p>
              : <pre className="wrap-anywhere whitespace-pre-wrap font-mono text-xs text-text-main">{fileContent.content}</pre>}
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-surface p-4 text-sm text-text-muted" role="status">Loading file…</div>
        )}
      </section>
      </div>
      {editor && <SkillEditorDrawer name={skill.name} busy={busy} run={run}
        onClose={() => { setEditor(false); setRevision((value) => value + 1); }} />}
      {dialog === "rename" && (
        <SkillRenameForm name={skill.name} busy={busy} run={run} onClose={() => setDialog(null)} />
      )}
      {(dialog === "update" || dialog === "delete") && (
        <ConfirmModal isOpen title={updating ? `Update ${skill.name}?` : `Delete ${skill.name}?`}
          onClose={() => { if (!busy) setDialog(null); }} onConfirm={confirmSkill}
          confirmText={updating ? "Update skill" : "Delete skill"} loading={busy === dialog}
          message={
            <>
              <span className="block">{updating
                ? forceUpdate ? "This skill has local edits. Updating replaces the current folder and saves it to backups." : "The current version will be moved to backups before updating."
                : "The skill folder will be moved to backups."}</span>
              {!updating && <span className="mt-3 block break-words">{linkedTargets.length
                ? `Links will be removed from ${linkedTargets.map(({ name }) => name).join(", ")}.` : "This skill has no target links to remove."}</span>}
              {skill.lockTracked && <span className="mt-3 block text-warning">{LOCK_WARNING}</span>}
            </>
          } />
      )}
    </div>
  );
}

function SkillRenameForm({ name, busy, run, onClose }) {
  const [value, setValue] = useState(name);

  async function submit() {
    const trimmed = value.trim();
    const result = await run("rename", () => requestSkills(skillEndpoint(name), { method: "PATCH", body: { to: trimmed } }),
      { success: "Skill renamed" });
    if (result) {
      onClose();
      router.replace(skillEndpoint(trimmed));
    }
  }

  return (
    <SkillsForm title="Rename skill" submitText="Rename" loading={busy === "rename"}
      disabled={!trimmedValid(value, name)} onClose={onClose} onSubmit={submit}>
      <Input label="Skill name" autoFocus value={value} maxLength={64} required
        onChange={(event) => setValue(event.target.value)} />
    </SkillsForm>
  );
}

function trimmedValid(value, original) {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed !== original;
}
