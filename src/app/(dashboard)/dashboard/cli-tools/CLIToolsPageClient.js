"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Badge, Button, Card, CardSkeleton, ConfirmModal } from "@/shared/components";
import { CLI_TOOLS } from "@/shared/constants/cliTools";
import ToolSummaryCard from "./components/ToolSummaryCard";
import AddToolModal from "./components/AddToolModal";
import { CLI_TOOL_WHITELIST, removeTool } from "./addedTools";
import { loadToolSettings, fetchToolStatuses, resetTool, saveAddedTools } from "./toolSettings";

function getDetectionBadge(status) {
  if (!status) return { label: "Checking", variant: "neutral" };
  if (status.has9Router) return { label: "Connected", variant: "success" };
  if (status.installed) return { label: "Installed", variant: "info" };
  return { label: "Not installed", variant: "neutral" };
}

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
    return <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>;
  }

  const unaddedTools = CLI_TOOL_WHITELIST.filter((id) => !added.includes(id));

  return (
    <div className="flex w-full flex-col gap-5 text-sm tabular-nums">
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-text-muted">
          {added.length > 0
            ? `${added.length} configured · ${unaddedTools.length} available to add`
            : "Select a supported CLI agent below to route its traffic through llmcheck."}
        </p>
        <Button size="sm" icon="add" onClick={() => setAdding(true)} disabled={!loaded || busy}>
          Add configuration
        </Button>
      </div>

      {added.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {added.map((toolId) => (
            <ToolSummaryCard
              key={toolId}
              toolId={toolId}
              tool={CLI_TOOLS[toolId]}
              status={toolStatuses[toolId]}
              disabled={busy}
              onRemove={() => {
                setError("");
                setRemoving(toolId);
              }}
            />
          ))}
        </div>
      )}

      {loaded && unaddedTools.length > 0 && (
        <div className="flex flex-col gap-2.5">
          {added.length > 0 && (
            <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Available CLI tools
            </h2>
          )}
          <Card padding="none" className="divide-y divide-border overflow-hidden">
            {unaddedTools.map((id) => {
              const tool = CLI_TOOLS[id];
              if (!tool) return null;
              const badge = getDetectionBadge(toolStatuses[id]);
              return (
                <div
                  key={id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-2/60"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border-subtle bg-surface-2 p-1">
                      {tool.image ? (
                        <Image
                          src={tool.image}
                          alt={tool.name}
                          width={24}
                          height={24}
                          className="size-6 object-contain"
                          sizes="24px"
                        />
                      ) : (
                        <span className="material-symbols-outlined text-[18px] text-text-muted">terminal</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-text-main">{tool.name}</span>
                        <Badge variant={badge.variant} size="md" dot>
                          {badge.label}
                        </Badge>
                      </div>
                      {tool.description && (
                        <p className="truncate text-xs text-text-muted">
                          {tool.description.replace(" — ", " · ")}
                        </p>
                      )}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    iconRight="arrow_forward"
                    disabled={!loaded || busy}
                    onClick={() => handleAdd(id)}
                  >
                    Configure
                  </Button>
                </div>
              );
            })}
          </Card>
        </div>
      )}

      <AddToolModal isOpen={adding} onClose={() => { if (!busy) setAdding(false); }} added={added} onAdd={handleAdd} busy={busy} />
      <ConfirmModal isOpen={removing !== null} onClose={() => { if (!busy) setRemoving(null); }} onConfirm={handleRemove} title="Remove configuration" message={`Remove ${CLI_TOOLS[removing]?.name || "this tool"}? Its llmcheck configuration will be reset first.`} confirmText="Remove" loading={busy} />
    </div>
  );
}
