"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, PageHeader, SegmentedControl } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { useNotificationStore } from "@/store/notificationStore";
import { requestSkills } from "./skillsClient";
import LibraryTab from "./components/LibraryTab";
import DiscoverTab from "./components/DiscoverTab";
import TargetsTab, { AdoptSkillModal } from "./components/TargetsTab";
import SkillsSettingsModal from "./components/SkillsSettingsModal";

const TABS = [
  { value: "library", label: "Library" },
  { value: "discover", label: "Discover" },
  { value: "targets", label: "Targets" },
];

async function loadSkills(signal) {
  const [overview, { presets }] = await Promise.all([
    requestSkills("", { signal }),
    requestSkills("/targets", { signal }),
  ]);
  return { overview, presets };
}

export default function SkillsPageClient() {
  const [tab, setTab] = useState("library");
  const { copied, copy } = useCopyToClipboard();
  const [overview, setOverview] = useState(null);
  const [presets, setPresets] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState("");
  const [settings, setSettings] = useState(null);
  const [adopt, setAdopt] = useState(null);
  const [libraryDialog, setLibraryDialog] = useState(null);
  const pending = useRef(false);
  const notify = useNotificationStore.getState();

  const applyData = useCallback((data) => {
    setOverview(data.overview);
    setPresets(data.presets);
    setLoadError("");
  }, []);
  const reportLoadError = useCallback((error) => {
    setLoadError(error.message);
    useNotificationStore.getState().error(error.message);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadSkills(controller.signal).then((data) => {
      if (!controller.signal.aborted) applyData(data);
    }).catch((error) => {
      if (!controller.signal.aborted) reportLoadError(error);
    });
    return () => controller.abort();
  }, [applyData, reportLoadError]);

  const refresh = () => loadSkills().then(applyData).catch(reportLoadError);

  async function run(key, operation, { reload = true, success } = {}) {
    if (pending.current) return null;
    pending.current = true;
    setBusy(key);
    try {
      const result = await operation();
      if (success) notify.success(success);
      if (reload) await refresh();
      return result;
    } catch (error) {
      notify.error(error.message);
      return null;
    } finally {
      pending.current = false;
      setBusy("");
    }
  }

  async function openSettings() {
    const data = await run("settings-load", () => requestSkills("/settings"), { reload: false });
    if (data) setSettings(data);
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

  return (
    <div className="w-full min-w-0">
      <PageHeader
        title="Skills"
        subtitle="One library of agent skills, linked into every agent and project"
        actions={(
          <>
            {tab === "library" && (
              <>
                <Button type="button" size="lg" icon="update" variant="secondary" onClick={checkUpdates} loading={busy === "check"}
                  disabled={Boolean(busy) || !overview?.skills.some(({ source }) => source?.sourceType === "github")}>Check updates</Button>
                <Button type="button" size="lg" icon="download" variant="secondary" onClick={() => setLibraryDialog({ mode: "import" })}
                  disabled={Boolean(busy) || !overview}>Import skill</Button>
                <Button type="button" size="lg" icon="add" onClick={() => setLibraryDialog({ mode: "new" })}
                  disabled={Boolean(busy) || !overview}>New skill</Button>
              </>
            )}
            <Button type="button" size="lg" variant="secondary" icon="settings" className="aspect-square px-0!"
              aria-label="Skills settings" title="Skills settings" onClick={openSettings}
              disabled={Boolean(busy)} loading={busy === "settings-load"} />
          </>
        )}
      />
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <SegmentedControl className="max-w-full self-start" options={TABS} value={tab}
            onChange={(next) => { if (!pending.current) { setLibraryDialog(null); setTab(next); } }} size="lg" />
          {tab === "library" && (
            <div className="flex min-w-0 items-center gap-2">
              {overview && (
                <>
                  <p className="min-w-0 truncate font-mono text-xs text-text-muted" title={overview.libraryDir}>{overview.libraryDir}</p>
                  <Button type="button" icon={copied ? "check" : "content_copy"} variant="ghost" className="shrink-0"
                    aria-label="Copy library path" title="Copy library path" onClick={() => copy(overview.libraryDir)} />
                </>
              )}
              <Button type="button" icon="refresh" variant="ghost" className="shrink-0"
                aria-label="Refresh library" title="Refresh library" onClick={() => run("refresh", refresh, { reload: false })}
                loading={busy === "refresh"} disabled={Boolean(busy)} />
            </div>
          )}
        </div>
        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full rounded-xl border border-danger/25 bg-danger/10 px-4 py-3 text-sm">
            <p role="alert" className="min-w-0 break-words text-danger-ink">Could not load skills data. {loadError}</p>
            <Button variant="secondary" disabled={Boolean(busy)} loading={busy === "refresh"}
              onClick={() => run("refresh", refresh, { reload: false })}>Retry</Button>
          </div>
        )}
        {tab === "library" && (
          <LibraryTab overview={overview} presets={presets} busy={busy} run={run}
            dialog={libraryDialog} setDialog={setLibraryDialog} onViewTargets={() => setTab("targets")} onAdopt={setAdopt} />
        )}
        {tab === "discover" && <DiscoverTab skills={overview?.skills} busy={busy} run={run} refresh={refresh} />}
        {tab === "targets" && (
          <TargetsTab overview={overview} presets={presets} busy={busy} run={run} onAdopt={setAdopt} />
        )}
      </div>
      {adopt && <AdoptSkillModal {...adopt} busy={busy} run={run} onClose={() => setAdopt(null)} />}
      {settings && <SkillsSettingsModal settings={settings} busy={busy} run={run} onClose={() => setSettings(null)} />}
    </div>
  );
}
