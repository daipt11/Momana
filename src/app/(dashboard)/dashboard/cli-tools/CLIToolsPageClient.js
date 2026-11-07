"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button, CardSkeleton, ConfirmModal } from "@/shared/components";
import { CLI_TOOLS } from "@/shared/constants/cliTools";
import ToolSummaryCard from "./components/ToolSummaryCard";
import AddToolModal from "./components/AddToolModal";
import { removeTool } from "./addedTools";
import { loadToolSettings, fetchToolStatuses, resetTool, saveAddedTools } from "./toolSettings";

export default function CLIToolsPageClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [toolStatuses, setToolStatuses] = useState({});
  const [added, setAdded] = useState([]);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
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
          if (!status || status.error || (status.installed !== false && typeof status.has9Router !== "boolean")) {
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

  if (loading) {
    return <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>;
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-1 sm:px-0">
      {error && <p role="alert" className="text-red-500">{error}</p>}
      <div className="flex justify-end">
        <Button onClick={() => setAdding(true)} disabled={!loaded || busy}>Add configuration</Button>
      </div>
      {loaded && !added.length && <p className="text-text-muted">No tools added. Add a configuration to get started.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {added.map((toolId) => (
          <ToolSummaryCard key={toolId} toolId={toolId} tool={CLI_TOOLS[toolId]} status={toolStatuses[toolId]} disabled={busy} onRemove={() => { setError(""); setRemoving(toolId); }} />
        ))}
      </div>
      <AddToolModal isOpen={adding} onClose={() => { if (!busy) setAdding(false); }} added={added} onAdd={handleAdd} busy={busy} />
      <ConfirmModal isOpen={removing !== null} onClose={() => { if (!busy) setRemoving(null); }} onConfirm={handleRemove} title="Remove configuration" message={`Remove ${CLI_TOOLS[removing]?.name || "this tool"}? Its 9Router configuration will be reset first.`} confirmText="Remove" loading={busy} />
    </div>
  );
}
