"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card } from "@/shared/components";
import { parseFrontmatter } from "@/lib/skills/frontmatter";
import { renderSkillMarkdown } from "../skillMarkdown";
import { requestSkills, skillEndpoint } from "../skillsClient";

const MAIN_FILE = "SKILL.md";

export function SourceBadge({ skill }) {
  const github = skill.source?.sourceType === "github";
  return (
    <Badge variant={github ? "neutral" : "success"} className={`shrink-0 rounded-sm! ${github ? "bg-surface-3!" : ""}`}>
      {github ? "GitHub" : "Local"}
    </Badge>
  );
}

function FileTree({ files }) {
  const folders = new Map();
  for (const file of files) {
    const parent = file.path.slice(0, file.path.lastIndexOf("/") + 1);
    if (!folders.has(parent)) folders.set(parent, []);
    folders.get(parent).push(file);
  }
  const roots = folders.get("") ?? [];
  const first = roots.find(({ path }) => path === MAIN_FILE);

  function renderEntries(entries) {
    return (
      <ul className="space-y-0.5">
        {entries.map(({ path, isDir, isSymlink }) => (
          <li key={path}>
            <div title={path} className={`flex items-start gap-1.5 rounded-sm px-2 py-1 font-mono text-xs wrap-anywhere ${path === MAIN_FILE
              ? "bg-surface-3 text-primary-ink" : "text-text-muted"}`}>
              <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[15px]">
                {isDir ? "folder" : isSymlink ? "link" : "description"}
              </span>
              <span>{path.split("/").at(-1)}{isDir ? "/" : ""}{isSymlink && <span className="sr-only"> (symlink)</span>}</span>
            </div>
            {isDir && folders.has(path + "/") && <div className="ml-3">{renderEntries(folders.get(path + "/"))}</div>}
          </li>
        ))}
      </ul>
    );
  }

  return renderEntries(first ? [first, ...roots.filter((entry) => entry !== first)] : roots);
}

export default function SkillPreview({ skill, revision, disabled, onEdit, children }) {
  const [preview, setPreview] = useState(null);
  const name = skill?.name;

  useEffect(() => {
    if (!name) return;
    const controller = new AbortController();
    const endpoint = skillEndpoint(name) + "/files";
    const options = { signal: controller.signal };
    Promise.allSettled([
      requestSkills(endpoint, options),
      requestSkills(endpoint + "?" + new URLSearchParams({ path: MAIN_FILE }), options),
    ]).then(([files, markdown]) => {
      if (!controller.signal.aborted) setPreview({ files, markdown });
    });
    return () => controller.abort();
  }, [name, revision]);

  const files = preview?.files.value;
  const markdown = preview?.markdown.value;
  const html = useMemo(() => {
    if (typeof markdown?.content !== "string") return "";
    const { body } = parseFrontmatter(markdown.content);
    return body.trim() ? renderSkillMarkdown(body) : "";
  }, [markdown]);

  return (
    <aside aria-label="Selected skill" className="min-w-0">
      <Card padding="none" className="flex min-w-0 flex-col gap-4 p-4 xl:p-6">
        <div className="flex flex-wrap items-start justify-between gap-1.5">
          <h2 className="text-xs font-medium uppercase tracking-wider text-primary-ink">Selected skill</h2>
          {skill && <SourceBadge skill={skill} />}
          {skill && <h3 className="w-full wrap-anywhere font-heading text-2xl font-semibold">{skill.displayName}</h3>}
        </div>
        {!skill ? <p className="text-sm text-text-muted">Select a skill to preview its files.</p> : (
          <>
            {skill.description && <p className="wrap-anywhere text-sm leading-relaxed text-text-muted">{skill.description}</p>}
            <section aria-label="Files" className="min-w-0 rounded-lg bg-bg/65 p-2">
              <h4 className="px-2 pb-1 text-xs font-medium uppercase tracking-wider text-text-muted">Files</h4>
              {files?.length > 0 ? (
                <div className="max-h-48 overflow-auto rounded-sm focus-visible:outline-2 focus-visible:outline-primary"
                  role="region" aria-label="Skill file tree" tabIndex={0}>
                  <FileTree files={files} />
                </div>
              ) : (
                <p className="px-2 text-xs text-text-muted" role="status">{!preview
                  ? "Loading files…" : files ? "No files found." : "Could not load files."}</p>
              )}
            </section>
            <section aria-label="SKILL.md preview" className="min-w-0 rounded-lg bg-bg/65 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">{MAIN_FILE}</h4>
                <Button type="button" size="sm" variant="secondary" icon="edit"
                  disabled={disabled} onClick={onEdit}>Edit Markdown</Button>
              </div>
              {html ? (
                <div className="max-h-80 overflow-auto rounded-sm wrap-anywhere text-sm leading-relaxed text-text-muted focus-visible:outline-2 focus-visible:outline-primary
                  [&_h1]:mb-2 [&_h1]:mt-3 [&_h1]:font-heading [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:text-text-main
                  [&_h2]:mb-2 [&_h2]:mt-3 [&_h2]:font-heading [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-text-main
                  [&_h3]:my-2 [&_h3]:font-semibold [&_h3]:text-text-main [&_p]:my-2 [&_pre]:overflow-auto
                  [&_pre]:rounded-sm [&_pre]:bg-surface [&_pre]:p-2 [&_code]:font-mono [&_code]:text-xs [&_code]:text-primary-ink
                  [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5
                  [&_td]:border [&_td]:border-border [&_td]:p-1 [&_th]:border [&_th]:border-border [&_th]:bg-surface-2 [&_th]:p-1"
                  role="region" aria-label="Rendered Markdown" tabIndex={0}
                  dangerouslySetInnerHTML={{ __html: html }} />
              ) : (
                <p className="text-xs text-text-muted" role="status">{!preview ? "Loading Markdown…"
                  : !markdown ? "Could not load Markdown."
                  : markdown.tooLarge ? "File exceeds the editor limit."
                  : markdown.binary ? "Binary file." : "No Markdown content."}</p>
              )}
            </section>
            {children}
          </>
        )}
      </Card>
    </aside>
  );
}
