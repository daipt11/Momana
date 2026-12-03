"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Badge, Button, Card, CardSkeleton, ConfirmModal, PageHeader } from "@/shared/components";
import { CLI_TOOLS } from "@/shared/constants/cliTools";
import ToolSummaryCard from "./components/ToolSummaryCard";
import AddToolModal from "./components/AddToolModal";
import { CLI_TOOL_WHITELIST, removeTool } from "./addedTools";
import { loadToolSettings, fetchToolStatuses, resetTool, saveAddedTools } from "./toolSettings";

function getDetectionBadge(status) {
  if (!status) return { label: "Checking", variant: "neutral" };
  if (status.hasMomana) return { label: "Connected", variant: "success" };
  if (status.installed) return { label: "Installed", variant: "info" };
  return { label: "Not detected", variant: "neutral" };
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

  if (loading) {
    return (
      <div className="min-w-0">
        <PageHeader title="CLI Tools" subtitle="Route your CLI agents through Momana." />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
      </div>
    );
  }

  const unaddedTools = CLI_TOOL_WHITELIST.filter((id) => !added.includes(id));

  return (
    <div className="w-full min-w-0">
      <PageHeader
        title="CLI Tools"
        subtitle="Select a supported CLI agent below to route its traffic through Momana."
        actions={(
          <Button icon="add" onClick={() => setAdding(true)} disabled={!loaded || busy}>
            Add configuration
          </Button>
        )}
      />
      <div className="flex min-w-0 flex-col gap-6 text-sm tabular-nums">
        {error && <p role="alert" className="rounded-xl border border-danger/25 bg-danger/10 px-4 py-3 text-sm text-danger-ink">{error}</p>}

        {added.length > 0 && (
          <section aria-label="Configured CLI tools">
            <h2 className="mb-4 font-heading text-xl font-semibold">Configured CLI tools</h2>
            <p className="mb-4 text-xs text-text-muted">{added.length} configured · {unaddedTools.length} available to add</p>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
          </section>
        )}

        {loaded && unaddedTools.length > 0 && (
          <section aria-label="Available CLI tools">
            {added.length > 0 && (
              <h2 className="mb-4 font-heading text-xl font-semibold">Available CLI tools</h2>
            )}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {unaddedTools.map((id) => {
                const tool = CLI_TOOLS[id];
                if (!tool) return null;
                const badge = getDetectionBadge(toolStatuses[id]);
                return (
                  <Card key={id} padding="none" className="flex min-w-0 flex-col gap-4 p-4">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface-2">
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
                          <h3 className="break-words font-heading text-base font-semibold text-text-main">{tool.name}</h3>
                          <Badge variant={badge.variant} size="md" dot>
                            {badge.label}
                          </Badge>
                        </div>
                        {tool.description && (
                          <p className="mt-1 text-xs leading-relaxed text-text-muted">
                            {tool.description.replace(" — ", " · ")}
                          </p>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      iconRight="arrow_forward"
                      disabled={!loaded || busy}
                      onClick={() => handleAdd(id)}
                    >
                      Configure
                    </Button>
                  </Card>
                );
              })}
            </div>
          </section>
        )}

      </div>

      <AddToolModal isOpen={adding} onClose={() => { if (!busy) setAdding(false); }} added={added} onAdd={handleAdd} busy={busy} />
      <ConfirmModal isOpen={removing !== null} onClose={() => { if (!busy) setRemoving(null); }} onConfirm={handleRemove} title="Remove configuration" message={`Remove ${CLI_TOOLS[removing]?.name || "this tool"}? Its Momana configuration will be reset first.`} confirmText="Remove" loading={busy} />
    </div>
  );
}
