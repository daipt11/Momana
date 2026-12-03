"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Button, ConfirmModal, Input } from "@/shared/components";
import Drawer from "@/shared/components/Drawer";
import { MONACO_VS_PATH } from "@/shared/constants/monaco";
import { useTheme } from "@/shared/hooks/useTheme";
import { useNotificationStore } from "@/store/notificationStore";
import { requestSkills, skillEndpoint } from "../skillsClient";
import { renderSkillMarkdown } from "../skillMarkdown";
import SkillsForm from "./SkillsForm";

const Editor = dynamic(() => import("@monaco-editor/react").then((module) => {
  module.loader.config({ paths: { vs: MONACO_VS_PATH } });
  return module.default;
}), { ssr: false });

const LANGUAGES = {
  md: "markdown", json: "json", js: "javascript", mjs: "javascript",
  ts: "typescript", py: "python", sh: "shell", bash: "shell", yml: "yaml",
  yaml: "yaml", css: "css", html: "html", xml: "xml", sql: "sql",
};

const EDITOR_OPTIONS = { minimap: { enabled: false }, wordWrap: "on", scrollBeyondLastLine: false, ariaLabel: "File contents" };
const fileQuery = (path) => "?" + new URLSearchParams({ path });
const showError = (message) => useNotificationStore.getState().error(message);

export default function SkillEditorDrawer({ name, busy, run, onClose }) {
  const [files, setFiles] = useState(null);
  const [selection, setSelection] = useState({ path: "SKILL.md" });
  const [file, setFile] = useState(null);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState(false);
  const [listError, setListError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [newPath, setNewPath] = useState("");
  const [listRevision, setListRevision] = useState(0);
  const { isDark } = useTheme();
  const endpoint = skillEndpoint(name) + "/files";
  const path = selection.path;
  const loaded = file?.selection === selection ? file : null;
  const editable = loaded && !selection.symlink && typeof loaded.content === "string";
  const dirty = editable && loaded.content !== text;
  const disabled = Boolean(busy);
  const isMainFile = path === "SKILL.md";

  useEffect(() => {
    const controller = new AbortController();
    requestSkills(endpoint, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setFiles(result);
      setListError("");
    }).catch((error) => {
      if (controller.signal.aborted) return;
      showError(error.message);
      setListError(error.message);
    });
    return () => controller.abort();
  }, [endpoint, listRevision]);

  useEffect(() => {
    if (selection.symlink) return;
    const controller = new AbortController();
    requestSkills(endpoint + fileQuery(path), { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setFile({ ...result, selection });
      setText(result.content ?? "");
    }).catch((error) => {
      if (controller.signal.aborted) return;
      showError(error.message);
      setFile({ error: error.message, selection });
    });
    return () => controller.abort();
  }, [endpoint, path, selection]);

  function select(entry) {
    setSelection(entry.isSymlink ? { path: entry.path, symlink: true, size: entry.size } : { path: entry.path });
    setPreview(false);
  }

  function leaveFile(next) {
    if (busy || dialog) return;
    if (dirty) setDialog({ type: "discard", next });
    else next();
  }

  async function saveFile() {
    const result = await run("save-file", () => requestSkills(endpoint, { method: "PUT", body: { path, content: text } }),
      { success: "File saved" });
    if (result) setFile({ selection, content: text, size: new TextEncoder().encode(text).length });
  }

  async function createFile() {
    const relative = newPath.trim();
    const valid = relative.split("/").every((part) => part && part !== "." && part !== ".." && !/[\\:\0]/.test(part));
    if (!valid) return showError("Enter a relative file path, for example examples/notes.md.");
    const result = await run("new-file", async () => {
      const currentFiles = await requestSkills(endpoint);
      if (currentFiles.some((file) => file.path.toLowerCase() === relative.toLowerCase())) {
        throw new Error("A file or folder with this path already exists.");
      }
      return requestSkills(endpoint, { method: "PUT", body: { path: relative, content: "" } });
    }, { success: "File created" });
    if (result) {
      setListRevision((revision) => revision + 1);
      select({ path: relative });
      setDialog(null);
    }
  }

  async function confirmFileAction() {
    if (dialog.type === "discard") {
      const { next } = dialog;
      setDialog(null);
      setText(loaded.content);
      next();
      return;
    }
    const deleting = dialog.type === "delete";
    const result = await run(dialog.type, () => {
      if (deleting) return requestSkills(endpoint + fileQuery(path), { method: "DELETE" });
      const body = new FormData();
      body.set("path", path);
      body.set("file", dialog.upload);
      return requestSkills(endpoint, { method: "POST", body });
    }, { success: deleting ? "File deleted" : "File replaced" });
    if (result) {
      setListRevision((revision) => revision + 1);
      select({ path: deleting ? "SKILL.md" : path });
      setDialog(null);
    }
  }

  function uploadFile(event) {
    const [upload] = event.target.files ?? [];
    event.target.value = "";
    if (upload) setDialog({ type: "replace", upload });
  }

  const deleteAllowed = !isMainFile && (selection.symlink || loaded && !loaded.error);
  const fileNotice = selection.symlink
    ? "Symlink. Edit the source file to change its contents."
    : loaded?.binary ? "Binary file." : "File exceeds the 1 MB editor limit.";
  const fallback = (
    <textarea aria-label="File contents" value={text} readOnly={disabled}
      onChange={(event) => setText(event.target.value)}
      className="h-full w-full resize-none bg-surface p-3 font-mono text-sm text-text-main focus:outline-brand-500" />
  );
  const confirm = {
    discard: ["Discard unsaved changes?", "Your edits to this file will be lost.", "Discard changes"],
    delete: [`Delete ${path}?`, "This removes the file from the library skill and all linked copies.", "Delete file"],
    replace: [`Replace ${path}?`, `This overwrites the file with ${dialog?.upload?.name ?? ""}.`, "Replace file"],
  }[dialog?.type];

  return (
    <Drawer isOpen title={`Edit ${name}`} width="xl" className="max-w-full" onClose={() => leaveFile(onClose)}>
      <div className="grid min-w-0 items-start gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <aside aria-label="Skill files" className="min-w-0 rounded-xl border border-border bg-bg">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-border bg-surface-2 px-3 py-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Files</h3>
            <Button type="button" size="sm" variant="ghost" icon="add" disabled={disabled || !files}
              onClick={() => leaveFile(() => { setNewPath(""); setDialog({ type: "new" }); })}>New file</Button>
          </div>
          <div className="max-h-40 overflow-auto p-2 sm:max-h-[65vh]">
            {listError && (
              <div className="p-2 text-xs text-text-muted">
                <p role="alert" className="break-words">{listError}</p>
                <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setListRevision((revision) => revision + 1)}>Retry</Button>
              </div>
            )}
            {!files && !listError && <p role="status" className="p-2 text-xs text-text-muted">Loading files…</p>}
            {files && (
              <ul className="text-xs">
                {files.map((entry) => (
                  <li key={entry.path}>
                    {entry.isDir ? (
                      <span className="flex items-start gap-2 break-all p-2 font-mono text-text-muted">
                        <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[16px]">folder</span>
                        {entry.path}/
                      </span>
                    ) : (
                      <button type="button" aria-current={entry.path === path ? "true" : undefined}
                        title={entry.path} disabled={disabled}
                        className={`flex w-full items-start gap-2 rounded-md p-2 text-left font-mono transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary ${entry.path === path ? "bg-primary/15 text-primary-ink" : "text-text-muted"}`}
                        onClick={() => { if (entry.path !== path) leaveFile(() => select(entry)); }}>
                        <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[16px]">description</span>
                        <span className="min-w-0 break-all">{entry.path}</span>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
        <section aria-label="File editor" className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2 px-4 py-2">
            <p className="min-w-0 break-all font-mono text-xs font-medium">{path}{dirty && <span className="ml-2 font-sans text-warning">Unsaved</span>}</p>
            <div className="flex flex-wrap items-center gap-1">
              {isMainFile && editable && (
                <Button type="button" size="sm" variant="secondary" aria-pressed={preview} disabled={disabled}
                  onClick={() => setPreview(!preview)}>{preview ? "Edit Markdown" : "Preview"}</Button>
              )}
              {deleteAllowed && (
                <Button type="button" size="sm" variant="ghost" icon="delete" aria-label={`Delete file ${path}`}
                  title="Delete file" disabled={disabled} onClick={() => setDialog({ type: "delete" })} />
              )}
              {editable && (
                <Button type="button" size="sm" loading={busy === "save-file"} disabled={disabled || !dirty} onClick={saveFile}>Save</Button>
              )}
            </div>
          </div>
          {loaded?.error ? (
            <div className="p-4 text-sm text-text-muted">
              <p role="alert" className="break-words">{loaded.error}</p>
              <Button type="button" size="sm" variant="ghost" onClick={() => setSelection({ ...selection })}>Retry</Button>
            </div>
          ) : editable ? (
            preview ? (
              <div className="max-h-[65vh] overflow-auto break-words p-4 text-sm leading-relaxed
                [&_h1]:my-4 [&_h1]:font-heading [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:my-4 [&_h2]:font-heading [&_h2]:text-lg [&_h2]:font-semibold
                [&_h3]:my-2 [&_h3]:font-heading [&_h3]:font-semibold [&_p]:my-2 [&_pre]:overflow-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-border
                [&_pre]:bg-bg [&_pre]:p-4 [&_code]:font-mono [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5
                [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:border-collapse [&_td]:border
                [&_td]:border-border [&_td]:p-1.5 [&_th]:border [&_th]:border-border [&_th]:bg-surface-2 [&_th]:p-2 [&_th]:text-xs [&_th]:uppercase [&_th]:text-text-muted"
                dangerouslySetInnerHTML={{ __html: renderSkillMarkdown(text) }} />
            ) : (
              <div className="h-[min(52vh,32rem)] min-h-52">
                <Editor height="100%" language={LANGUAGES[path.split(".").at(-1)?.toLowerCase()] ?? "plaintext"}
                  theme={isDark ? "vs-dark" : "light"} value={text} onChange={(value) => setText(value ?? "")}
                  loading={fallback} options={{ ...EDITOR_OPTIONS, readOnly: disabled }} />
              </div>
            )
          ) : loaded || selection.symlink ? (
            <div className="space-y-3 p-4 text-sm text-text-muted">
              <p>{fileNotice} {(loaded?.size ?? selection.size).toLocaleString()} bytes.</p>
              {!selection.symlink && (
                <Input label="Replace with a file" type="file" disabled={disabled} onChange={uploadFile} />
              )}
            </div>
          ) : <p className="p-4 text-sm text-text-muted" role="status">Loading file…</p>}
        </section>
      </div>
      {dialog?.type === "new" && (
        <SkillsForm title="New file" submitText="Create file" disabled={!newPath.trim()} loading={busy === "new-file"}
          onClose={() => setDialog(null)} onSubmit={createFile}>
          <Input label="File path" required value={newPath} placeholder="examples/notes.md"
            onChange={(event) => setNewPath(event.target.value)} hint="Use a nested path to create its folders." />
        </SkillsForm>
      )}
      {confirm && (
        <ConfirmModal isOpen title={confirm[0]} message={confirm[1]} confirmText={confirm[2]}
          loading={busy === dialog.type} onConfirm={confirmFileAction} onClose={() => { if (!busy) setDialog(null); }} />
      )}
    </Drawer>
  );
}
