"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button, CardSkeleton, ConfirmModal, Modal, PageHeader } from "@/shared/components";
import { CLI_TOOLS } from "@/shared/constants/cliTools";
import ToolSummaryCard from "./components/ToolSummaryCard";
import AddToolModal from "./components/AddToolModal";
import ToolInstallationGuide, { CLI_INSTALL_GUIDES } from "./components/ToolInstallationGuide";
import { CLI_TOOL_WHITELIST, removeTool } from "./addedTools";
import { loadToolSettings, fetchToolStatuses, resetTool, saveAddedTools } from "./toolSettings";

export default function CLIToolsPageClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [toolStatuses, setToolStatuses] = useState({});
  const [added, setAdded] = useState([]);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [guideTool, setGuideTool] = useState(null);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    loadToolSettings().then(({ added, statuses }) => {
      if (mounted) {
        setAdded(added);
        setToolStatuses(statuses);
        setLoaded(true);
      }
    }).catch((error) => {
      if (mounted) setError(error.message);
    }).finally(() => {
      if (mounted) setLoading(false);
    });
    return () => { mounted = false; };
  }, []);

  const save = async (list) => {
    await saveAddedTools(list);
    setAdded(list);
  };

  const handleAdd = async (id) => {
    if (busy || added.includes(id)) return;
    setBusy(true);
    setError("");
    try {
      await save([...added, id]);
      setAdding(false);
      router.push(`/dashboard/cli-tools/${id}`);
    } catch (error) {
      setError(error.message);
      setAdding(false);
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const statuses = await fetchToolStatuses();
      setToolStatuses(statuses);
      const result = await removeTool(removing, added, {
        getStatus: (id) => {
          const status = statuses[id];
          if (!status || status.error || (status.installed !== false && typeof status.hasMomana !== "boolean")) {
            throw new Error(status?.error?.message || status?.error || "Unable to verify tool configuration. Try again.");
          }
          return status;
        },
        reset: resetTool,
        save,
      });
      if (!result.ok) setError(result.error);
    } catch (error) {
      setError(error.message);
    } finally {
      setRemoving(null);
      setBusy(false);
    }
  };

  const handleScan = async () => {
    setScanning(true);
    setError("");
    try {
      setToolStatuses(await fetchToolStatuses());
    } catch (error) {
      setError(error.message);
    } finally {
      setScanning(false);
    }
  };

  if (loading) {
    return (
      <div className="min-w-0">
        <PageHeader title="CLI Tools" subtitle="Route your CLI agents through Momana." />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
      </div>
    );
  }

  const unaddedTools = CLI_TOOL_WHITELIST.filter((id) => !added.includes(id));
  const disabled = !loaded || busy || scanning;

  return (
    <div className="w-full min-w-0">
      <PageHeader
        title="CLI Tools"
        subtitle="Point your coding agents at Momana."
        actions={(
          <>
            <Button size="lg" variant="secondary" icon="radar" onClick={handleScan} loading={scanning} disabled={!loaded || busy}>
              Scan local tools
            </Button>
            <Button size="lg" icon="add" onClick={() => setAdding(true)} disabled={disabled}>
              Add configuration
            </Button>
          </>
        )}
      />
      <div className="flex min-w-0 flex-col gap-6 text-sm tabular-nums">
        {error && <p role="alert" className="rounded-xl border border-danger/25 bg-danger/10 px-4 py-3 text-sm text-danger-ink">{error}</p>}

        {loaded && (
          <section aria-label="Supported CLI tools">
            {added.length > 0 && <p className="mb-3 text-xs text-text-muted">{added.length} added · {unaddedTools.length} available to add</p>}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {[...added, ...unaddedTools].map((toolId) => (
                <ToolSummaryCard
                  key={toolId}
                  toolId={toolId}
                  tool={CLI_TOOLS[toolId]}
                  status={toolStatuses[toolId] === null ? { error: true } : toolStatuses[toolId]}
                  disabled={disabled}
                  onAdd={added.includes(toolId) ? undefined : () => handleAdd(toolId)}
                  onGuide={CLI_INSTALL_GUIDES[toolId] ? () => setGuideTool(CLI_TOOLS[toolId]) : undefined}
                  onRemove={added.includes(toolId) ? () => {
                    setError("");
                    setRemoving(toolId);
                  } : undefined}
                />
              ))}
            </div>
          </section>
        )}

      </div>

      <AddToolModal isOpen={adding} onClose={() => { if (!busy) setAdding(false); }} added={added} onAdd={handleAdd} busy={busy} />
      <Modal isOpen={guideTool !== null} onClose={() => setGuideTool(null)} title={`${guideTool?.name || ""} Installation Guide`}>
        {guideTool && <ToolInstallationGuide tool={guideTool} />}
      </Modal>
      <ConfirmModal isOpen={removing !== null} onClose={() => { if (!busy) setRemoving(null); }} onConfirm={handleRemove} title="Remove configuration" message={`Remove ${CLI_TOOLS[removing]?.name || "this tool"}? Its Momana configuration will be reset first.`} confirmText="Remove" loading={busy} />
    </div>
  );
}
