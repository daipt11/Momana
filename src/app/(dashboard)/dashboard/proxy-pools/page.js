"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, CardSkeleton, Input, Modal, Toggle, ConfirmModal, PageHeader } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import { maskProxyUrl, parseProxyList, resolveProxyUrl } from "./proxyLine";
import RelayDeployModal, { DeploySteps } from "./RelayDeployModal";

const RELAYS = {
  cloudflare: { label: "Cloudflare Workers", icon: "cloud", tier: "100,000 requests per day" },
  vercel: { label: "Vercel", icon: "change_history", tier: "100GB bandwidth/month, 500K edge invocations" },
  deno: { label: "Deno Deploy", icon: "bolt", tier: "1M requests and 100GiB outbound traffic per month" },
  netlify: { label: "Netlify Edge", icon: "hub", tier: "125,000 function invocations and 100GB bandwidth per month" },
};
const PROXY_TYPE = { label: "Proxy", icon: "lan" };

function RelayType({ type }) {
  const relay = RELAYS[type] || PROXY_TYPE;
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-primary-ink">{relay.icon}</span>
      {relay.label}
    </span>
  );
}

function getStatusVariant(status) {
  if (status === "active") return "success";
  if (status === "error") return "error";
  return "default";
}

function formatDateTime(value) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never";
  return date.toLocaleString();
}

function normalizeFormData(data = {}) {
  return {
    name: data.name || "",
    proxyUrl: data.proxyUrl || "",
    noProxy: data.noProxy || "",
    isActive: data.isActive !== false,
    strictProxy: data.strictProxy === true,
  };
}

export default function ProxyPoolsPage() {
  const [proxyPools, setProxyPools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showFormModal, setShowFormModal] = useState(false);
  const [showBatchImportModal, setShowBatchImportModal] = useState(false);
  const [deployPlatform, setDeployPlatform] = useState(null);
  const [showRelayMenu, setShowRelayMenu] = useState(true);
  const [editingProxyPool, setEditingProxyPool] = useState(null);
  const [formData, setFormData] = useState(normalizeFormData());
  const [batchImportText, setBatchImportText] = useState("");
  const [importErrors, setImportErrors] = useState([]);
  const [proxyUrlError, setProxyUrlError] = useState("");
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [testingId, setTestingId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [healthChecking, setHealthChecking] = useState(false);
  const [healthProgress, setHealthProgress] = useState({ current: 0, total: 0 });
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const notify = useNotificationStore();
  const healthAbortRef = useRef(null);

  useEffect(() => () => healthAbortRef.current?.abort(), []);

  const fetchProxyPools = useCallback(async () => {
    try {
      const res = await fetch("/api/proxy-pools?includeUsage=true", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setProxyPools(data.proxyPools || []);
      }
    } catch (error) {
      console.log("Error fetching proxy pools:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProxyPools();
  }, [fetchProxyPools]);

  const resetForm = () => {
    setEditingProxyPool(null);
    setFormData(normalizeFormData());
    setProxyUrlError("");
  };

  const openCreateModal = () => {
    resetForm();
    setShowFormModal(true);
  };

  const openEditModal = (proxyPool) => {
    setEditingProxyPool(proxyPool);
    setFormData(normalizeFormData(proxyPool));
    setProxyUrlError("");
    setShowFormModal(true);
  };

  const closeFormModal = () => {
    setShowFormModal(false);
    resetForm();
  };

  const handleSave = async () => {
    const payload = {
      name: formData.name.trim(),
      proxyUrl: formData.proxyUrl.trim(),
      noProxy: formData.noProxy.trim(),
      isActive: formData.isActive === true,
      strictProxy: formData.strictProxy === true,
    };

    if (!payload.name || !payload.proxyUrl) return;

    // An unchanged URL is not re-validated, so pools saved before this check can still be edited.
    if (!editingProxyPool || payload.proxyUrl !== editingProxyPool.proxyUrl) {
      try {
        payload.proxyUrl = resolveProxyUrl(payload.proxyUrl);
      } catch {
        setProxyUrlError("Enter a full proxy URL or host:port:user:pass");
        return;
      }
    }

    setSaving(true);
    try {
      const isEdit = !!editingProxyPool;
      const res = await fetch(isEdit ? `/api/proxy-pools/${editingProxyPool.id}` : "/api/proxy-pools", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        await fetchProxyPools();
        closeFormModal();
        notify.success(editingProxyPool ? "Proxy pool updated" : "Proxy pool created");
      } else {
        const data = await res.json();
        notify.error(data.error || "Failed to save proxy pool");
      }
    } catch (error) {
      console.log("Error saving proxy pool:", error);
      notify.error("Failed to save proxy pool");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (proxyPool) => {
    setConfirmState({
      title: "Delete Proxy Pool",
      message: `Delete proxy pool "${proxyPool.name}"?`,
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/proxy-pools/${proxyPool.id}`, { method: "DELETE" });
          if (res.ok) {
            setProxyPools((prev) => prev.filter((item) => item.id !== proxyPool.id));
            notify.success("Proxy pool deleted");
            return;
          }

          const data = await res.json();
          if (res.status === 409) {
            notify.warning(`Cannot delete: ${data.boundConnectionCount || 0} connection(s) are still using this pool.`);
          } else {
            notify.error(data.error || "Failed to delete proxy pool");
          }
        } catch (error) {
          console.log("Error deleting proxy pool:", error);
          notify.error("Failed to delete proxy pool");
        }
      }
    });
  };

  const handleTest = async (proxyPoolId) => {
    setTestingId(proxyPoolId);
    try {
      const res = await fetch(`/api/proxy-pools/${proxyPoolId}/test`, { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        notify.error(data.error || "Failed to test proxy");
        return;
      }

      await fetchProxyPools();
      notify.success(data.ok ? "Proxy test passed" : "Proxy test failed");
    } catch (error) {
      console.log("Error testing proxy pool:", error);
      notify.error("Failed to test proxy");
    } finally {
      setTestingId(null);
    }
  };

  const handleToggleActive = async (pool) => {
    const next = !pool.isActive;
    setProxyPools((prev) => prev.map((p) => p.id === pool.id ? { ...p, isActive: next } : p));
    try {
      const res = await fetch(`/api/proxy-pools/${pool.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: next }),
      });
      if (!res.ok) {
        setProxyPools((prev) => prev.map((p) => p.id === pool.id ? { ...p, isActive: pool.isActive } : p));
        notify.error("Failed to update active state");
      }
    } catch (error) {
      console.log("Error toggling active:", error);
      setProxyPools((prev) => prev.map((p) => p.id === pool.id ? { ...p, isActive: pool.isActive } : p));
    }
  };

  const allSelected = proxyPools.length > 0 && selectedIds.length === proxyPools.length;
  const toggleSelect = (id) => setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  const toggleSelectAll = () => setSelectedIds(allSelected ? [] : proxyPools.map((p) => p.id));
  const clearSelection = () => setSelectedIds([]);

  const bulkSetActive = async (isActive) => {
    const targets = selectedIds.length > 0 ? selectedIds : proxyPools.map((p) => p.id);
    if (targets.length === 0) return;
    setBulkBusy(true);
    try {
      let ok = 0; let failed = 0;
      for (const id of targets) {
        try {
          const res = await fetch(`/api/proxy-pools/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isActive }),
          });
          if (res.ok) ok += 1; else failed += 1;
        } catch { failed += 1; }
      }
      await fetchProxyPools();
      notify.success(`${isActive ? "Activated" : "Deactivated"} ${ok}${failed ? `, failed ${failed}` : ""}`);
    } finally {
      setBulkBusy(false);
    }
  };

  const bulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setConfirmState({
      title: "Delete Proxy Pools",
      message: `Delete ${selectedIds.length} proxy pool(s)?`,
      onConfirm: async () => {
        setConfirmState(null);
        setBulkBusy(true);
        try {
          let ok = 0; let blocked = 0; let failed = 0;
          for (const id of selectedIds) {
            try {
              const res = await fetch(`/api/proxy-pools/${id}`, { method: "DELETE" });
              if (res.ok) ok += 1;
              else if (res.status === 409) blocked += 1;
              else failed += 1;
            } catch { failed += 1; }
          }
          await fetchProxyPools();
          clearSelection();
          notify.success(`Deleted ${ok}${blocked ? `, ${blocked} bound` : ""}${failed ? `, ${failed} failed` : ""}`);
        } finally {
          setBulkBusy(false);
        }
      }
    });
  };

  const handleHealthCheck = async () => {
    const targets = selectedIds.length > 0
      ? proxyPools.filter((p) => selectedIds.includes(p.id))
      : proxyPools;
    if (targets.length === 0) return;
    setHealthChecking(true);
    setHealthProgress({ current: 0, total: targets.length });
    let alive = 0; const deadIds = [];
    let done = 0;
    const controller = new AbortController();
    healthAbortRef.current = controller;
    const { signal } = controller;
    const CONCURRENCY = 10;
    const queue = [...targets];

    const worker = async () => {
      while (!signal.aborted && queue.length > 0) {
        const pool = queue.shift();
        if (!pool) break;
        try {
          const res = await fetch(`/api/proxy-pools/${pool.id}/test`, { method: "POST", signal });
          const data = await res.json();
          if (signal.aborted) return;
          if (res.ok && data.ok) alive += 1; else deadIds.push(pool.id);
        } catch {
          if (!signal.aborted) deadIds.push(pool.id);
        } finally {
          if (!signal.aborted) {
            done += 1;
            setHealthProgress({ current: done, total: targets.length });
          }
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));
    if (signal.aborted) return;
    await fetchProxyPools();
    if (signal.aborted) return;
    setHealthChecking(false);
    setHealthProgress({ current: 0, total: 0 });

    if (deadIds.length > 0) {
      setConfirmState({
        title: "Disable Dead Proxies",
        message: `Alive: ${alive}, Dead: ${deadIds.length}.\n\nDisable ${deadIds.length} dead proxies?`,
        onConfirm: async () => {
          setConfirmState(null);
          setBulkBusy(true);
          try {
            for (const id of deadIds) {
              try {
                await fetch(`/api/proxy-pools/${id}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ isActive: false }),
                });
              } catch {}
            }
            await fetchProxyPools();
            notify.success(`Disabled ${deadIds.length} dead proxies`);
          } finally {
            setBulkBusy(false);
          }
        }
      });
    } else {
      notify.success(`Health check done. Alive: ${alive}, Dead: ${deadIds.length}`);
    }
  };

  // Cleanup selectedIds when pools change
  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => proxyPools.some((p) => p.id === id)));
  }, [proxyPools]);

  const openBatchImportModal = () => {
    setBatchImportText("");
    setImportErrors([]);
    setShowBatchImportModal(true);
  };

  const closeBatchImportModal = () => {
    if (importing) return;
    setImportErrors([]);
    setShowBatchImportModal(false);
  };

  const handleBatchImport = async () => {
    const { entries: parsedEntries, errors } = parseProxyList(batchImportText);

    if (errors.length > 0) {
      setImportErrors(errors);
      return;
    }

    if (parsedEntries.length === 0) {
      notify.warning("Please paste at least one proxy line.");
      return;
    }

    setImporting(true);
    try {
      const existingKeys = new Set(
        proxyPools.map((pool) => `${(pool.proxyUrl || "").trim()}|||${(pool.noProxy || "").trim()}`)
      );

      let created = 0;
      let skipped = 0;
      let failed = 0;

      for (const entry of parsedEntries) {
        const dedupeKey = `${entry.proxyUrl}|||`;
        if (existingKeys.has(dedupeKey)) {
          skipped += 1;
          continue;
        }

        const res = await fetch("/api/proxy-pools", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: entry.name,
            proxyUrl: entry.proxyUrl,
            noProxy: "",
            isActive: true,
          }),
        });

        if (res.ok) {
          created += 1;
          existingKeys.add(dedupeKey);
        } else {
          failed += 1;
        }
      }

      await fetchProxyPools();
      setShowBatchImportModal(false);
      notify.success(`Batch import completed: Created ${created}, Skipped ${skipped}, Failed ${failed}`);
    } catch (error) {
      console.log("Error batch importing proxies:", error);
      notify.error("Batch import failed");
    } finally {
      setImporting(false);
    }
  };

  const activeCount = useMemo(
    () => proxyPools.filter((pool) => pool.isActive === true).length,
    [proxyPools]
  );
  const unhealthyCount = proxyPools.filter((pool) => pool.testStatus === "error").length;

  if (loading) {
    return (
      <div className="flex w-full flex-col gap-6">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <PageHeader
        title="Proxy Pools"
        subtitle="Route upstream traffic through relays for IP diversity."
        actions={(
          <>
            <Button size="lg" variant="secondary" icon="upload_file" onClick={openBatchImportModal}>
              Batch Import
            </Button>
            <Button size="lg" variant="primary" icon="add" onClick={openCreateModal}>
              Add Proxy Pool
            </Button>
          </>
        )}
      />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-4 sm:px-6">
        <p className="flex items-center gap-2 text-sm text-text-muted">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary-ink">info</span>
          Inactive pools are ignored by runtime resolution.
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge variant="success" dot>{activeCount} Active</Badge>
          <Badge variant={unhealthyCount ? "danger" : "neutral"} dot>{unhealthyCount} Unhealthy</Badge>
        </div>
      </div>
      <Card padding="none" className="mb-6 min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-surface-2 px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="configured-relays" className="font-heading text-xl font-semibold">Configured Relays</h2>
            <Badge variant="neutral">{proxyPools.length} {proxyPools.length === 1 ? "pool" : "pools"}</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {proxyPools.length > 0 && (
              <label className="mr-1 flex cursor-pointer items-center gap-1.5 text-xs text-text-muted select-none">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = !allSelected && selectedIds.length > 0;
                  }}
                  onChange={toggleSelectAll}
                  aria-label="Select all proxy pools"
                  className="size-4 rounded-[4px] border border-border"
                />
                <span>{allSelected ? "Unselect all" : "Select all"}</span>
              </label>
            )}
            {proxyPools.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                icon={healthChecking ? "progress_activity" : "health_and_safety"}
                onClick={handleHealthCheck}
                disabled={healthChecking || bulkBusy || proxyPools.length === 0}
              >
                {healthChecking ? `Checking ${healthProgress.current}/${healthProgress.total}` : "Health Check"}
              </Button>
            )}
          </div>
        </div>

        {(selectedIds.length > 0 || healthChecking) && (
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-2 px-4 py-2.5">
            <span className="material-symbols-outlined text-[16px] text-text-muted">checklist</span>
            <span className="text-xs font-medium text-text-main tabular-nums">
              {selectedIds.length > 0 ? `${selectedIds.length} selected` : "Checking all pools"}
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && (
                <>
                  <Button size="sm" variant="secondary" icon="toggle_on" onClick={() => bulkSetActive(true)} disabled={bulkBusy || healthChecking}>
                    Activate
                  </Button>
                  <Button size="sm" variant="secondary" icon="toggle_off" onClick={() => bulkSetActive(false)} disabled={bulkBusy || healthChecking}>
                    Deactivate
                  </Button>
                  <Button size="sm" variant="secondary" icon="delete" onClick={bulkDelete} disabled={bulkBusy || healthChecking}>
                    Delete
                  </Button>
                  <Button size="sm" variant="ghost" onClick={clearSelection} disabled={bulkBusy || healthChecking}>
                    Clear
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {proxyPools.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm font-medium text-text-main mb-1">No proxy pools configured</p>
            <p className="text-xs text-text-muted mb-4">
              Add an HTTP/SOCKS5 proxy or deploy a serverless edge relay, then assign it to provider connections.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button size="sm" icon="add" onClick={openCreateModal}>Add Proxy Pool</Button>
              <Button size="sm" variant="secondary" icon="upload" onClick={openBatchImportModal}>Batch Import</Button>
            </div>
          </div>
        ) : (
          <div role="region" aria-labelledby="configured-relays" tabIndex={0} className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
            <table aria-labelledby="configured-relays" className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-field text-xs font-semibold uppercase tracking-wide text-text-muted">
                <tr className="[&>th]:px-3 [&>th]:py-3">
                  <th scope="col"><span className="sr-only">Select pool</span></th>
                  <th scope="col">Name</th>
                  <th scope="col">Type</th>
                  <th scope="col">Proxy URL</th>
                  <th scope="col">Connections</th>
                  <th scope="col">Health</th>
                  <th scope="col">Active</th>
                  <th scope="col" className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {proxyPools.map((pool) => (
                  <tr key={pool.id} className={`transition-colors hover:bg-surface-2 [&>td]:px-3 [&>td]:py-4 ${pool.testStatus === "error" ? "bg-danger/5" : ""}`}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${pool.name}`}
                        checked={selectedIds.includes(pool.id)}
                        onChange={() => toggleSelect(pool.id)}
                        className="size-4 shrink-0 rounded-[4px] border border-border"
                      />
                    </td>
                    <td className="min-w-32 break-all font-semibold">{pool.name}</td>
                    <td className="text-text-muted"><RelayType type={pool.type} /></td>
                    <td className="min-w-36 max-w-64">
                      <code title={maskProxyUrl(pool.proxyUrl)} className="block max-w-44 truncate rounded-md bg-field px-2 py-1 text-xs text-primary-ink">{maskProxyUrl(pool.proxyUrl)}</code>
                      {pool.noProxy ? (
                        <p className="mt-1 break-all text-xs text-text-muted">No proxy: <span className="font-mono">{pool.noProxy}</span></p>
                      ) : null}
                    </td>
                    <td><Badge variant="neutral">{pool.boundConnectionCount || 0} bound</Badge></td>
                    <td className="min-w-32 max-w-64">
                      <Badge variant={getStatusVariant(pool.testStatus)} size="md" dot>
                        {pool.testStatus || "unknown"}
                      </Badge>
                      <p className="mt-2 text-xs tabular-nums text-text-muted [overflow-wrap:anywhere]">
                        Last tested: {formatDateTime(pool.lastTestedAt)}
                        {pool.lastError ? ` · ${pool.lastError}` : ""}
                      </p>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <Toggle
                          size="sm"
                          checked={pool.isActive === true}
                          onChange={() => handleToggleActive(pool)}
                          label={<span className="sr-only">{`${pool.name} active`}</span>}
                          className="gap-0"
                        />
                        <Badge variant={pool.isActive ? "success" : "default"} size="md">
                          {pool.isActive ? "active" : "inactive"}
                        </Badge>
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleTest(pool.id)}
                          aria-label={`Test ${pool.name}`}
                          className="inline-flex size-8 items-center justify-center rounded-[6px] text-text-muted hover:text-text-main hover:bg-surface-3 transition-colors cursor-pointer"
                          title="Test proxy"
                          disabled={testingId === pool.id}
                        >
                          <span
                            className="material-symbols-outlined text-[18px]"
                            style={testingId === pool.id ? { animation: "spin 1s linear infinite" } : undefined}
                          >
                            {testingId === pool.id ? "progress_activity" : "science"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(pool)}
                          aria-label={`Edit ${pool.name}`}
                          className="inline-flex size-8 items-center justify-center rounded-[6px] text-text-muted hover:text-text-main hover:bg-surface-3 transition-colors cursor-pointer"
                          title="Edit"
                        >
                          <span className="material-symbols-outlined text-[18px]">edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(pool)}
                          aria-label={`Delete ${pool.name}`}
                          className="inline-flex size-8 items-center justify-center rounded-[6px] text-text-muted hover:text-danger hover:bg-danger/10 transition-colors cursor-pointer"
                          title="Delete"
                        >
                          <span className="material-symbols-outlined text-[18px]">delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card padding="none" className="p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-heading text-xl font-semibold">Deploy a relay</h2>
            <p className="mt-1 text-sm text-text-muted">Set up a serverless relay on your preferred platform.</p>
          </div>
          <DeploySteps />
          <Button
            size="sm"
            variant="ghost"
            icon={showRelayMenu ? "expand_less" : "expand_more"}
            aria-controls="relay-platforms"
            aria-expanded={showRelayMenu}
            onClick={() => setShowRelayMenu(!showRelayMenu)}
          >
            {showRelayMenu ? "Hide platforms" : "Show platforms"}
          </Button>
        </div>
        <div id="relay-platforms" hidden={!showRelayMenu} className={showRelayMenu ? "mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" : undefined}>
          {Object.keys(RELAYS).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setDeployPlatform(type)}
              className="flex flex-col items-start rounded-lg border border-border bg-field p-4 text-left transition-colors hover:border-primary hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
            >
              <span aria-hidden="true" className="mb-4 flex w-full items-center justify-between text-text-muted">
                <span className="material-symbols-outlined rounded-md bg-surface-3 p-2 text-[20px] text-primary-ink">{RELAYS[type].icon}</span>
                <span className="material-symbols-outlined text-[18px]">arrow_outward</span>
              </span>
              <span className="block font-semibold">{RELAYS[type].label}</span>
              <span className="mt-1 block text-xs leading-relaxed text-text-muted">Free tier: {RELAYS[type].tier}</span>
            </button>
          ))}
        </div>
      </Card>

      <Modal
        isOpen={showBatchImportModal}
        title="Batch Import Proxies"
        onClose={closeBatchImportModal}
        size="lg"
      >
        <div className="flex flex-col gap-4">
          <div>
            <label htmlFor="batch-proxy-list" className="text-xs font-medium text-text-main mb-1.5 block">Paste Proxy List (One per line)</label>
            <textarea
              value={batchImportText}
              onChange={(e) => {
                setBatchImportText(e.target.value);
                setImportErrors([]);
              }}
              id="batch-proxy-list"
              aria-invalid={importErrors.length > 0 || undefined}
              aria-describedby={importErrors.length > 0 ? "batch-proxy-errors batch-proxy-formats" : "batch-proxy-formats"}
              placeholder={"http://user:pass@127.0.0.1:7897\n127.0.0.1:7897:user:pass"}
              className="w-full min-h-[160px] p-3 text-xs font-mono text-text-main bg-surface border border-border rounded-[6px] focus:outline-none focus:border-brand-500 focus-visible:shadow-focus transition-colors placeholder:text-text-subtle custom-scrollbar"
            />
            {importErrors.length > 0 && (
              <div id="batch-proxy-errors" role="alert" className="mt-1.5 max-h-32 overflow-y-auto custom-scrollbar text-xs text-danger-ink">
                <ul className="space-y-0.5">
                  {importErrors.map((message) => <li key={message}>{message}</li>)}
                </ul>
              </div>
            )}
            <p id="batch-proxy-formats" className="text-xs text-text-muted mt-1.5">
              Supported formats: protocol://user:pass@host:port, host:port:user:pass
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-2">
            <Button size="sm" fullWidth onClick={handleBatchImport} disabled={!batchImportText.trim() || importing}>
              {importing ? "Importing..." : "Import"}
            </Button>
            <Button size="sm" fullWidth variant="ghost" onClick={closeBatchImportModal} disabled={importing}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>

      <RelayDeployModal
        key={deployPlatform ?? "closed"}
        platform={deployPlatform}
        isOpen={!!deployPlatform}
        onClose={() => setDeployPlatform(null)}
        onDeployed={async (data) => {
          await fetchProxyPools();
          setDeployPlatform(null);
          notify.success(`Deployed: ${data.deployUrl}`);
        }}
      />

      <Modal
        isOpen={showFormModal}
        title={editingProxyPool ? "Edit Proxy Pool" : "Add Proxy Pool"}
        onClose={closeFormModal}
        size="md"
      >
        <div className="flex flex-col gap-4">
          <Input
            label="Name"
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="Office Proxy"
          />
          <Input
            label="Proxy URL"
            value={formData.proxyUrl}
            onChange={(e) => {
              setFormData((prev) => ({ ...prev, proxyUrl: e.target.value }));
              setProxyUrlError("");
            }}
            error={proxyUrlError}
            placeholder="http://127.0.0.1:7897"
            inputClassName="font-mono text-xs"
          />
          <Input
            label="No Proxy"
            value={formData.noProxy}
            onChange={(e) => setFormData((prev) => ({ ...prev, noProxy: e.target.value }))}
            placeholder="localhost,127.0.0.1,.internal"
            hint="Comma-separated hosts/domains to bypass proxy"
            inputClassName="font-mono text-xs"
          />

          <div className="flex flex-col gap-3 rounded-[6px] border border-border bg-surface-2 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-sm text-text-main">Active</p>
              <p className="text-xs text-text-muted mt-0.5">Inactive pools are ignored by runtime resolution.</p>
            </div>
            <Toggle
              checked={formData.isActive === true}
              onChange={() => setFormData((prev) => ({ ...prev, isActive: !prev.isActive }))}
              disabled={saving}
            />
          </div>

          <div className="flex flex-col gap-3 rounded-[6px] border border-border bg-surface-2 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-sm text-text-main">Strict Proxy</p>
              <p className="text-xs text-text-muted mt-0.5">Fail request if proxy is unreachable instead of falling back to direct.</p>
            </div>
            <Toggle
              checked={formData.strictProxy === true}
              onChange={() => setFormData((prev) => ({ ...prev, strictProxy: !prev.strictProxy }))}
              disabled={saving}
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-2">
            <Button
              size="sm"
              fullWidth
              onClick={handleSave}
              disabled={!formData.name.trim() || !formData.proxyUrl.trim() || saving}
            >
              {saving ? "Saving..." : "Save"}
            </Button>
            <Button size="sm" fullWidth variant="ghost" onClick={closeFormModal} disabled={saving}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirm Modal */}
      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        variant="danger"
      />
    </div>
  );
}
