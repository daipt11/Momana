"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, CardSkeleton, ConfirmModal, PageHeader } from "@/shared/components";
import { AI_PROVIDERS } from "@/shared/constants/providers";
import { useNotificationStore } from "@/store/notificationStore";
import PricingOverrideModal, { FIELD_LABELS } from "./PricingOverrideModal";
import { PRICING_FIELDS } from "./pricingDraft";

export default function PricingPage() {
  const [overrides, setOverrides] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [nodeNames, setNodeNames] = useState({});
  const [editing, setEditing] = useState(null); // { row } while the add/edit dialog is open
  const [confirmState, setConfirmState] = useState(null);
  const [removing, setRemoving] = useState(false);
  const notify = useNotificationStore();

  const load = useCallback(() => fetch("/api/pricing", { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("load failed");
      return response.json();
    })
    // shortcut: GET merges in PROVIDER_PRICING, which is empty; if it gains entries, filter out rows equal to a default.
    .then((data) => {
      setOverrides(data);
      setLoadFailed(false);
    })
    .catch(() => setLoadFailed(true)), []);

  useEffect(() => {
    load();
    fetch("/api/provider-nodes", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => setNodeNames(Object.fromEntries((data.nodes ?? []).map((node) => [node.id, node.name]))))
      .catch(() => {});
  }, [load]);

  const providerName = (id) => AI_PROVIDERS[id]?.name || nodeNames[id] || id;

  const rows = Object.entries(overrides ?? {}).flatMap(([provider, models]) =>
    Object.entries(models).map(([model, pricing]) => ({ provider, model, pricing }))
  );

  const remove = async (query) => {
    setRemoving(true);
    try {
      const response = await fetch(`/api/pricing${query}`, { method: "DELETE" });
      if (response.ok) {
        setConfirmState(null);
        await load();
      } else {
        const data = await response.json().catch(() => ({}));
        notify.error(data.error || "Failed to remove override");
      }
    } catch {
      notify.error("Failed to remove override");
    }
    setRemoving(false);
  };

  const confirmRemove = ({ provider, model }) => {
    // The API reads an empty model or provider as a wider reset.
    if (!provider || !model) {
      notify.error("This override has no provider or model name, so it cannot be removed on its own");
      return;
    }
    setConfirmState({
      title: "Remove override",
      message: `Remove the override for ${model} (${providerName(provider)})?`,
      confirmText: "Remove",
      onConfirm: () => remove(`?${new URLSearchParams({ provider, model })}`),
    });
  };

  const confirmRemoveAll = () => setConfirmState({
    title: "Remove all overrides",
    message: "Remove every price override? Built-in rates apply afterwards.",
    confirmText: "Remove all",
    onConfirm: () => remove(""),
  });

  const addButton = (
    <Button size="lg" icon="add" onClick={() => setEditing({ row: null })} disabled={!overrides}>
      Add override
    </Button>
  );

  return (
    <div className="min-w-0">
      <PageHeader title="Pricing" subtitle="Override the per-model rates used for cost estimates" actions={addButton} />

      {loadFailed ? (
        <Card>
          <div role="alert" className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-sm text-danger">Failed to load price overrides.</p>
            <Button variant="secondary" icon="refresh" onClick={load}>Retry</Button>
          </div>
        </Card>
      ) : !overrides ? (
        <CardSkeleton />
      ) : rows.length === 0 ? (
        <Card>
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-sm text-text-muted">No overrides. Built-in rates apply.</p>
            <Button variant="secondary" icon="add" onClick={() => setEditing({ row: null })}>Add override</Button>
          </div>
        </Card>
      ) : (
        <Card padding="none">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
            <h2 id="price-overrides" className="text-sm font-semibold">Overrides ($ per 1M tokens)</h2>
            <Button size="sm" variant="ghost" icon="delete_sweep" onClick={confirmRemoveAll}>Remove all</Button>
          </div>
          <div role="region" aria-labelledby="price-overrides" tabIndex={0} className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
            <table aria-labelledby="price-overrides" className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-field text-xs font-semibold uppercase tracking-wide text-text-muted">
                <tr className="[&>th]:px-3 [&>th]:py-3">
                  <th scope="col">Provider</th>
                  <th scope="col">Model</th>
                  {PRICING_FIELDS.map((field) => <th key={field} scope="col" className="text-right">{FIELD_LABELS[field]}</th>)}
                  <th scope="col" className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr key={JSON.stringify([row.provider, row.model])} className="transition-colors hover:bg-surface-2 [&>td]:px-3 [&>td]:py-3">
                    <td>{providerName(row.provider)}</td>
                    <td className="break-all font-mono text-xs">{row.model}</td>
                    {PRICING_FIELDS.map((field) => (
                      <td key={field} className="text-right tabular-nums">
                        {row.pricing[field] !== undefined ? `$${row.pricing[field]}`
                          : <span className="text-text-muted">{field === "input" || field === "output" ? "—" : "Default"}</span>}
                      </td>
                    ))}
                    <td>
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" icon="edit" aria-label={`Edit ${row.model} (${providerName(row.provider)})`} onClick={() => setEditing({ row })}>Edit</Button>
                        <Button size="sm" variant="ghost" icon="delete" aria-label={`Remove ${row.model} (${providerName(row.provider)})`} onClick={() => confirmRemove(row)}>Remove</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-border px-4 py-3 text-xs text-text-muted">
            Default or $0 in Cached or Cache write is billed at this row&apos;s input rate; in Reasoning, at its output rate.
          </p>
        </Card>
      )}

      {editing && (
        <PricingOverrideModal
          row={editing.row}
          overrides={overrides}
          providerName={providerName}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}

      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => !removing && setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmText={confirmState?.confirmText}
        loading={removing}
      />
    </div>
  );
}
