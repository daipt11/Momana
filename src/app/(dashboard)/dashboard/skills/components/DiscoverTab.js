"use client";

import { useEffect, useState } from "react";
import { Badge, Button, Card, ConfirmModal, Input } from "@/shared/components";
import { CURATED_SKILL_REPOS } from "@/shared/constants/skillAgents";
import { useNotificationStore } from "@/store/notificationStore";
import { requestSkills } from "../skillsClient";

const browseRepo = (repo) => requestSkills("/discover/repo?" + new URLSearchParams({ repo }));
const numberFormat = new Intl.NumberFormat("en", { notation: "compact" });

function installDetails(repo, skill) {
  return { repo: `${repo.owner}/${repo.repo}`, ref: repo.ref, commitSha: repo.commitSha, ...skill };
}

export default function DiscoverTab({ skills, busy, run, refresh }) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(null);
  const [repoInput, setRepoInput] = useState("");
  const [repo, setRepo] = useState(null);
  const [install, setInstall] = useState(null);
  const term = query.trim();
  const disabled = Boolean(busy);
  const matches = search?.term === term ? search : null;
  const replace = install?.replace === true;

  useEffect(() => {
    if (!term) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const results = await requestSkills("/discover/search?" + new URLSearchParams({ q: term }), { signal: controller.signal });
        if (!controller.signal.aborted) setSearch({ term, results });
      } catch (error) {
        if (controller.signal.aborted) return;
        setSearch({ term, error: error.message });
        useNotificationStore.getState().error(error.message);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  async function browse(input) {
    const trimmed = input.trim();
    if (!trimmed) return;
    setRepoInput(trimmed);
    const result = await run("browse", () => browseRepo(trimmed), { reload: false });
    if (result) setRepo(result);
  }

  async function resolveSearch(item) {
    const selection = await run(item.id, async () => {
      const repository = await browseRepo(item.repo);
      const skill = repository.skills.find(({ name }) => name === item.skillId);
      if (!skill) throw new Error(`Could not find ${item.skillId || item.name} in ${item.repo}.`);
      return installDetails(repository, skill);
    }, { reload: false });
    if (selection?.installed) useNotificationStore.getState().info("This skill is already installed.");
    else if (selection) setInstall(selection);
  }

  async function confirmInstall() {
    const { repo, ref, skillPath, name } = install;
    const result = await run("install", async () => {
      try {
        const result = await requestSkills("/install", { method: "POST", body: { repo, ref, skillPath, name, replace } });
        await refresh();
        useNotificationStore.getState().success("Skill installed");
        return result;
      } catch (error) {
        if (error.code === "EXISTS" && !replace) return { collision: true };
        throw error;
      }
    }, { reload: false });
    if (result?.collision) {
      setInstall({ ...install, replace: true });
    } else if (result) {
      setInstall(null);
    }
  }

  const repoResultName = repo ? `${repo.owner}/${repo.repo}` : "";
  const githubPath = install && `https://github.com/${install.repo}/tree/${encodeURIComponent(install.commitSha)}` +
    (install.skillPath ? "/" + install.skillPath.split("/").map(encodeURIComponent).join("/") : "");
  const isInstalled = (skill) => skills ? skills.some(({ source }) =>
    source?.sourceType === "github" && source.repo?.toLowerCase() === repoResultName.toLowerCase() && source.skillPath === skill.skillPath
  ) : skill.installed;
  // Search hits only carry skills.sh's id (the skill folder name), so match on repo + name.
  const searchInstalled = (item) => skills?.some((skill) => skill.name === (item.skillId || item.name) &&
    skill.source?.sourceType === "github" && skill.source.repo?.toLowerCase() === item.repo?.toLowerCase()) ?? false;

  return (
    <section aria-label="Discover" className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
      <Card title="Search skills.sh" padding="none" className="min-w-0 p-4 xl:p-6">
        <Input label="Search skills" icon="search" placeholder="e.g. React" maxLength={512} value={query}
          onChange={(event) => setQuery(event.target.value)} />
        {term && !matches && <p role="status" className="mt-4 text-sm text-text-muted">Searching…</p>}
        {matches?.error && <p className="mt-4 break-words text-sm text-text-muted" role="alert">{matches.error}</p>}
        {term && matches?.results?.length === 0 && <p className="mt-4 text-sm text-text-muted">No skills found.</p>}
        {term && matches?.results?.length > 0 && (
          <ul className="mt-4 overflow-hidden rounded-lg bg-bg/65">
            {matches.results.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 even:bg-surface-2/50">
                <div className="min-w-0 text-sm">
                  <p className="break-words font-medium">{item.name}</p>
                  <p className="break-all font-mono text-xs text-text-muted">{item.source}</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 text-right">
                  {typeof item.installs === "number" && <span className="text-xs tabular-nums text-text-muted">{numberFormat.format(item.installs)} installs</span>}
                  {searchInstalled(item) ? (
                    <Badge variant="success">Installed</Badge>
                  ) : (
                    <>
                      <Button type="button" size="sm" variant="secondary" disabled={disabled || !item.installable}
                        loading={busy === item.id} aria-label={`Install ${item.name}`} onClick={() => resolveSearch(item)}>Install</Button>
                      {!item.installable && <p className="mt-1 text-xs text-text-muted">Not on GitHub</p>}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Browse a GitHub repo" padding="none" className="min-w-0 p-4 xl:p-6">
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); if (!disabled) browse(repoInput); }}>
          <Input className="min-w-0 flex-1" label="GitHub repository" placeholder="owner/repo or GitHub URL"
            value={repoInput} onChange={(event) => setRepoInput(event.target.value)} />
          <Button type="submit" variant="secondary" loading={busy === "browse"} disabled={disabled || !repoInput.trim()}>Browse</Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Curated repositories">
          {CURATED_SKILL_REPOS.map((name) => (
            <Button key={name} type="button" size="sm" variant="ghost" className="border border-border" disabled={disabled}
              onClick={() => browse(name)}>{name}</Button>
          ))}
        </div>
        {repo && (
          <div className="mt-4 overflow-hidden rounded-lg bg-bg/65">
            <p className="break-all bg-surface-2 px-3 py-2 text-sm font-medium">{repoResultName} <span className="text-xs font-normal text-text-muted">· {repo.ref}</span></p>
            {repo.truncated && <p className="px-3 py-2 text-sm text-warning">GitHub returned a partial file tree. Some skills may be missing.</p>}
            {repo.skills.length === 0 && <p className="px-3 py-2 text-sm text-text-muted">No skill folders found.</p>}
            <ul>
              {repo.skills.map((skill) => (
                <li key={skill.skillPath} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 even:bg-surface-2/50">
                  <div className="min-w-0 text-sm">
                    <p className="break-words font-medium">{skill.name}</p>
                    <p className="break-all font-mono text-xs text-text-muted">{skill.skillPath || "/"}</p>
                  </div>
                  {isInstalled(skill) ? (
                    <Badge variant="success">Installed</Badge>
                  ) : (
                    <Button type="button" size="sm" variant="secondary" disabled={disabled} aria-label={`Install ${skill.name}`}
                      onClick={() => setInstall(installDetails(repo, skill))}>Install</Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
      {install && (
        <ConfirmModal isOpen title={replace ? `Replace ${install.name}?` : `Install ${install.name}?`}
          variant={replace ? "danger" : "primary"} confirmText={replace ? "Replace (backup)" : "Install skill"}
          loading={busy === "install"} onConfirm={confirmInstall} onClose={() => { if (!busy) setInstall(null); }}
          message={
            <>
              <span className="block break-all font-mono text-xs">{install.repo} · {install.skillPath || "/"}</span>
              {githubPath && <a href={githubPath} target="_blank" rel="noreferrer" className="mt-2 block text-sm underline">Review files on GitHub</a>}
              {replace && <span className="mt-3 block">This name is already in the library. Momana will back up the current folder before replacing it.</span>}
              <span className="mt-3 block text-warning">Skills can contain scripts that your agents will run. Install only from sources you trust.</span>
            </>
          } />
      )}
    </section>
  );
}
