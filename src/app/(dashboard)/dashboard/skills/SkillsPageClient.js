"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, PageHeader, SegmentedControl } from "@/shared/components";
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
  const [overview, setOverview] = useState(null);
  const [presets, setPresets] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState("");
  const [settings, setSettings] = useState(null);
  const [adopt, setAdopt] = useState(null);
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

  return (
    <div className="w-full min-w-0">
      <PageHeader
        title="Skills"
        subtitle="Manage one skill library and link skills to agents and projects."
        actions={(
          <Button type="button" variant="secondary" icon="settings" aria-label="Skills settings"
            title="Skills settings" onClick={openSettings} disabled={Boolean(busy)} loading={busy === "settings-load"} />
        )}
      />
      <div className="flex min-w-0 flex-col gap-6">
        <SegmentedControl className="max-w-full self-start" options={TABS} value={tab} onChange={(next) => { if (!pending.current) setTab(next); }} size="lg" />
        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full rounded-xl border border-danger/25 bg-danger/10 px-4 py-3 text-sm">
            <p role="alert" className="min-w-0 break-words text-danger-ink">Could not load skills data. {loadError}</p>
            <Button variant="secondary" disabled={Boolean(busy)} loading={busy === "refresh"}
              onClick={() => run("refresh", refresh, { reload: false })}>Retry</Button>
          </div>
        )}
        {tab === "library" && (
          <LibraryTab overview={overview} presets={presets} busy={busy} run={run} refresh={refresh}
            onViewTargets={() => setTab("targets")} onAdopt={setAdopt} />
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
