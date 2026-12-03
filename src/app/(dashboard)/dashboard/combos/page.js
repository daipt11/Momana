"use client";

import { useState, useEffect } from "react";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { restrictToVerticalAxis, restrictToParentElement } from "@dnd-kit/modifiers";
import { Card, Button, Modal, Input, CardSkeleton, ConfirmModal, CapacityBadges, Toggle, Badge, PageHeader } from "@/shared/components";
import { useModelCaps } from "@/shared/hooks/useModelCaps";

import { InlineModelSelect } from "@/shared/components/ModelSelectModal";
import ComboEditor, { ComboCard, STRATEGY_OPTIONS } from "./ComboRow";
import { validateComboAlias } from "./comboRowHelpers";

// Capacity adapter: global fallback pools of models per input-modality capability.
// A request needing a capability the target model/combo lacks switches straight
// to the first enabled model here instead of erroring or dropping the data.
const CAPACITY_ADAPTER_CAPS = [
  { key: "vision", label: "Vision", icon: "visibility", desc: "images (png, jpg, webp)" },
  // pdf, videoInput temporarily hidden: no translator support yet for those blocks.
  { key: "audioInput", label: "Audio", icon: "graphic_eq", desc: "audio input" },
];
const DEFAULT_FALLBACK_MODEL = "oc/mimo-v2.6-flash-free";
const EMPTY_CAP_ENTRY = { enabled: true, roundRobin: false, models: [] };
const EMPTY_CAPACITY_ADAPTER = {
  vision: { ...EMPTY_CAP_ENTRY },
  pdf: { ...EMPTY_CAP_ENTRY },
  audioInput: { ...EMPTY_CAP_ENTRY },
  videoInput: { ...EMPTY_CAP_ENTRY },
};
const upgradeLegacyModel = (m) => (m === "oc/mimo-v2.5-free" ? DEFAULT_FALLBACK_MODEL : m);

// Backward-compat: legacy stored form was an array of {model, enabled}.
function normalizeCapEntry(entry) {
  if (Array.isArray(entry)) {
    return { enabled: true, roundRobin: false, models: entry.map((e) => upgradeLegacyModel(e?.model || e)).filter(Boolean) };
  }
  if (entry && typeof entry === "object") {
    return {
      enabled: entry.enabled !== false,
      roundRobin: !!entry.roundRobin,
      models: Array.isArray(entry.models) ? entry.models.map(upgradeLegacyModel).filter(Boolean) : [],
    };
  }
  return { ...EMPTY_CAP_ENTRY };
}

export default function CombosPage() {
  const [combos, setCombos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [activeProviders, setActiveProviders] = useState([]);
  const [comboStrategies, setComboStrategies] = useState({});
  const [capacityAdapter, setCapacityAdapter] = useState(EMPTY_CAPACITY_ADAPTER);
  const { getCaps } = useModelCaps();
  const [confirmState, setConfirmState] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedComboId, setSelectedComboId] = useState(null);
  const [comboStatuses, setComboStatuses] = useState({});
  const [orderError, setOrderError] = useState("");
  const [reordering, setReordering] = useState(false);
  const comboSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const handleComboDragEnd = async ({ active, over }) => {
    if (reordering || !over || active.id === over.id) return;
    const previous = combos;
    const next = arrayMove(combos, combos.findIndex((c) => c.id === active.id), combos.findIndex((c) => c.id === over.id));
    setCombos(next);
    setOrderError("");
    setReordering(true);
    try {
      const response = await fetch("/api/combos/order", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: next.map((c) => c.id) }),
      });
      if (!response.ok) throw new Error("Failed to reorder combos");
    } catch (error) {
      setCombos(previous);
      setOrderError(error.message);
    } finally {
      setReordering(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Case-insensitive search over the combo name and its model ids, so both
  // "deepseek" and "deepseek-v4.1-flash" find the right rows.
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredCombos = normalizedQuery
    ? combos.filter((c) => {
        if ([c.name, c.displayName, c.notes].join(" ").toLowerCase().includes(normalizedQuery)) return true;
        return (c.models || []).some((m) => String(m).toLowerCase().includes(normalizedQuery));
      })
    : combos;

  const fetchData = async () => {
    try {
      const [combosRes, providersRes, settingsRes] = await Promise.all([
        fetch("/api/combos"),
        fetch("/api/providers"),
        fetch("/api/settings"),
      ]);
      const combosData = await combosRes.json();
      const providersData = await providersRes.json();
      const settingsData = settingsRes.ok ? await settingsRes.json() : {};

      if (combosRes.ok) setCombos(combosData.combos || []);
      if (providersRes.ok) {
        setActiveProviders((providersData.connections || []).filter((c) => c.isActive !== false));
      }
      setComboStrategies(settingsData.comboStrategies || {});
      const rawAdapter = settingsData.capacityAdapter || {};
      const normalized = {};
      for (const cap of CAPACITY_ADAPTER_CAPS) {
        normalized[cap.key] = normalizeCapEntry(rawAdapter[cap.key]);
      }
      setCapacityAdapter(normalized);
    } catch (error) {
      console.log("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSetCapacityAdapter = async (next) => {
    setCapacityAdapter(next);
    try {
      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ capacityAdapter: next }),
      });
    } catch (error) {
      console.log("Error updating capacity adapter:", error);
    }
  };

  const handleCreate = async (data) => {
    try {
      const res = await fetch("/api/combos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        await fetchData();
        setShowCreateModal(false);
      } else {
        const err = await res.json();
        alert(err.error || "Failed to create combo");
      }
    } catch (error) {
      console.log("Error creating combo:", error);
    }
  };

  const handleUpdate = async (id, data) => {
    const res = await fetch(`/api/combos/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || "Failed to update combo");
    }
    await fetchData();
  };

  const handleModelsChange = async (id, models) => {
    const previousModels = combos.find((combo) => combo.id === id)?.models || [];
    setCombos((prev) => prev.map((combo) => combo.id === id ? { ...combo, models } : combo));
    try {
      const res = await fetch(`/api/combos/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ models }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update models");
      }
    } catch (error) {
      setCombos((prev) => prev.map((combo) => combo.id === id ? { ...combo, models: previousModels } : combo));
      throw error;
    }
  };

  const pruneStrategiesForNames = (names, base = comboStrategies) => {
    const updated = { ...base };
    for (const name of names) delete updated[name];
    return updated;
  };

  const persistComboStrategies = async (updated) => {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comboStrategies: updated }),
    });
    setComboStrategies(updated);
  };

  const handleDelete = async (id) => {
    const combo = combos.find((c) => c.id === id);
    setConfirmState({
      title: "Delete Combo",
      message: combo ? `Delete combo "${combo.name}"?` : "Delete this combo?",
      onConfirm: async () => {
        setConfirmState((prev) => prev ? { ...prev, loading: true } : null);
        try {
          const res = await fetch(`/api/combos/${id}`, { method: "DELETE" });
          if (res.ok) {
            if (combo?.name) {
              await persistComboStrategies(pruneStrategiesForNames([combo.name]));
            }
            setCombos((prev) => prev.filter((c) => c.id !== id));
          }
          setConfirmState(null);
        } catch (error) {
          console.log("Error deleting combo:", error);
          setConfirmState((prev) => prev ? { ...prev, loading: false } : null);
        }
      }
    });
  };

  // Merge a per-combo strategy patch into settings.comboStrategies. Passing an empty
  // patch (strategy back to default "fallback") drops the entry entirely.
  const handleSetComboStrategy = async (comboName, patch) => {
    try {
      const updated = { ...comboStrategies };
      const next = { ...(updated[comboName] || {}), ...patch };
      // Prune to keep settings clean: default fallback with no extras = no entry.
      if (!next.fallbackStrategy || next.fallbackStrategy === "fallback") {
        delete updated[comboName];
      } else {
        updated[comboName] = next;
      }

      await persistComboStrategies(updated);
    } catch (error) {
      console.log("Error updating combo strategy:", error);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  const selectedCombo = combos.find((combo) => combo.id === selectedComboId) || combos[0];
  const comboByName = Object.fromEntries(combos.map((combo) => [combo.name, combo.models]));
  const modelCount = combos.reduce((sum, combo) => sum + (Array.isArray(combo.models) ? combo.models.length : 0), 0);
  const adapters = (
    <CapacityAdapterSection
      capacityAdapter={capacityAdapter}
      onChange={handleSetCapacityAdapter}
      activeProviders={activeProviders}
      getCaps={getCaps}
    />
  );

  return (
    <div className="min-w-0">
      <PageHeader
        title="Combo"
        subtitle="Create model combos with fallback support"
        actions={(
          <span className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs tabular-nums text-text-muted">
            {combos.length} {combos.length === 1 ? "combo" : "combos"} · {modelCount} {modelCount === 1 ? "model entry" : "model entries"}
          </span>
        )}
      />
      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-label="Combos" className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-32 flex-1">
              <span aria-hidden="true" className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-text-muted">
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter combos or models..."
                aria-label="Filter combos or models"
                className="h-10 w-full rounded-lg border border-border bg-surface pl-9 pr-8 text-sm text-text-main transition-colors placeholder:text-text-subtle focus:border-primary-ink focus:outline-none focus-visible:shadow-focus"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-text-muted transition-colors hover:text-text-main focus-visible:outline-primary-ink"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">close</span>
                </button>
              )}
            </div>
            <Button type="button" icon="add" size="lg" className="h-10 shrink-0 rounded-lg px-3" onClick={() => setShowCreateModal(true)}>
              Create Combo
            </Button>
          </div>

          {orderError && <p role="alert" className="text-sm text-danger">{orderError}</p>}
          {combos.length === 0 ? (
            <Card className="py-10 text-center">
              <span aria-hidden="true" className="material-symbols-outlined mb-2 text-text-muted">hub</span>
              <p className="font-medium text-text-main">No combos yet</p>
              <p className="mt-1 text-sm text-text-muted">Create a combo to group models under one routing alias.</p>
            </Card>
          ) : filteredCombos.length === 0 ? (
            <Card className="py-10 text-center">
              <p className="font-medium text-text-main">No combos match “{searchQuery.trim()}”</p>
              <p className="mb-4 mt-1 text-sm text-text-muted">Try a shorter query, or clear the search to see all {combos.length} combos.</p>
              <Button type="button" variant="secondary" onClick={() => setSearchQuery("")}>Clear search</Button>
            </Card>
          ) : (
            <>
              {normalizedQuery && (
                <p className="text-xs text-text-muted">{filteredCombos.length} of {combos.length} shown</p>
              )}
              <DndContext sensors={comboSensors} collisionDetection={closestCenter} onDragStart={() => setSelectedComboId(selectedCombo.id)} onDragEnd={handleComboDragEnd} modifiers={[restrictToVerticalAxis]}>
                <SortableContext items={filteredCombos.map((combo) => combo.id)} strategy={verticalListSortingStrategy}>
                  <ul className="flex min-w-0 flex-col gap-2">
                    {filteredCombos.map((combo) => (
                      <ComboCard
                        key={combo.id}
                        combo={combo}
                        selected={combo.id === selectedCombo.id}
                        onSelect={() => setSelectedComboId(combo.id)}
                        strategy={comboStrategies[combo.name]}
                        status={comboStatuses[combo.id]}
                        reorderDisabled={reordering}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
            </>
          )}
          <details className="group rounded-lg border border-border bg-surface px-4 py-2.5 text-xs text-text-muted">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded font-medium text-text-main focus-visible:outline-primary-ink">
              <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-text-muted">help</span>
              How routing strategies work
              <span aria-hidden="true" className="material-symbols-outlined ml-auto text-[16px] text-text-muted transition-transform group-open:rotate-180">expand_more</span>
            </summary>
            <dl className="mt-3 grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-2">
              {STRATEGY_OPTIONS.map(({ value, label, description }) => (
                <div key={value}>
                  <dt className="font-medium text-text-main">{label}</dt>
                  <dd className="mt-0.5">{description}</dd>
                </div>
              ))}
            </dl>
          </details>
        </section>
        <div className="min-w-0">
          {/* Keep draft metadata when a different combo is selected. */}
          {selectedCombo ? combos.map((combo) => (
            <ComboEditor
              key={combo.id}
              combo={combo}
              selected={combo.id === selectedCombo.id}
              getCaps={getCaps}
              comboByName={comboByName}
              activeProviders={activeProviders}
              onSave={(data) => handleUpdate(combo.id, data)}
              onModelsChange={(models) => handleModelsChange(combo.id, models)}
              onDelete={() => handleDelete(combo.id)}
              strategy={comboStrategies[combo.name]}
              onSetStrategy={(patch) => handleSetComboStrategy(combo.name, patch)}
              status={comboStatuses[combo.id]}
              setStatus={(update) => setComboStatuses((prev) => {
                const current = prev[combo.id] || {};
                const patch = typeof update === "function" ? update(current) : update;
                return { ...prev, [combo.id]: { ...current, ...patch } };
              })}
            >
              {combo.id === selectedCombo.id && adapters}
            </ComboEditor>
          )) : (
            <Card className="p-4 sm:p-6">{adapters}</Card>
          )}
        </div>
      </div>

      {/* Create Modal - Use key to force remount and reset state */}
      {showCreateModal && (
        <ComboFormModal
          key="create"
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          onSave={handleCreate}
          activeProviders={activeProviders}
        />
      )}

      {/* Confirm (delete / generate presets) */}
      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => !confirmState?.loading && setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        confirmText={confirmState?.confirmText || "Confirm"}
        variant={confirmState?.variant || "danger"}
        loading={!!confirmState?.loading}
      />
    </div>
  );
}

function CapacityAdapterSection({ capacityAdapter, onChange, activeProviders, getCaps }) {
  return (
    <details className="group rounded-lg border border-border bg-field">
      <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-lg px-4 py-3 text-sm font-medium text-text-main hover:bg-surface-2 focus-visible:outline-primary-ink">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-text-muted">tune</span>
        Modality Fallback Adapters
        <span aria-hidden="true" className="material-symbols-outlined ml-auto text-[18px] text-text-muted transition-transform group-open:rotate-180">expand_more</span>
      </summary>
      <div className="flex flex-col gap-3 px-3 pb-3 pt-1">
        <p className="text-xs text-text-muted">
          Auto-routes requests with images or audio when the target model lacks support.
        </p>
        <Card padding="none" className="divide-y divide-border">
          {CAPACITY_ADAPTER_CAPS.map((cap) => (
            <CapacityAdapterCap
              key={cap.key}
              cap={cap}
              entry={capacityAdapter[cap.key] || EMPTY_CAP_ENTRY}
              onChange={(entry) => onChange({ ...capacityAdapter, [cap.key]: entry })}
              activeProviders={activeProviders}
              getCaps={getCaps}
            />
          ))}
        </Card>
      </div>
    </details>
  );
}

function CapacityAdapterCap({ cap, entry, onChange, activeProviders, getCaps }) {
  const [showModelSelect, setShowModelSelect] = useState(false);
  const { enabled, roundRobin, models } = entry;

  const patch = (p) => onChange({ ...entry, ...p });

  const handleAdd = (model) => {
    const value = model?.value || model?.name || model;
    if (!value || models.includes(value)) return;
    patch({ models: [...models, value] });
  };

  const handleDeselect = (model) => {
    const value = model?.value || model?.name || model;
    const next = models.filter((m) => m !== value);
    patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next });
  };

  const handleRemove = (index) => {
    const next = models.filter((_, i) => i !== index);
    patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next });
  };

  const handleMove = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= models.length) return;
    const next = [...models];
    [next[index], next[target]] = [next[target], next[index]];
    patch({ models: next });
  };

  return (
    <div className={`px-4 py-3 ${!enabled ? "opacity-55" : ""}`}>
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        {/* Master toggle + icon + label + compact default summary */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <Toggle
            checked={enabled}
            onChange={(v) => patch({ enabled: v })}
            aria-label={`Enable ${cap.label} adapter`}
          />
          <span className="material-symbols-outlined text-text-muted text-[18px] shrink-0">{cap.icon}</span>
          <span className="text-sm font-medium text-text-main">{cap.label}</span>
          <span className="text-xs text-text-muted">({cap.desc})</span>
          {models.length === 0 && (
            <span className="text-xs text-text-muted">
              · Default fallback: <code className="font-mono text-text-main">{DEFAULT_FALLBACK_MODEL}</code>
            </span>
          )}
        </div>

        {/* Actions: Round-robin toggle + Add Model */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          <label className="flex items-center gap-1.5 text-xs text-text-muted cursor-pointer select-none">
            <Toggle
              checked={roundRobin}
              onChange={(v) => patch({ roundRobin: v })}
              disabled={!enabled}
              aria-label={`Round-robin ${cap.label} adapter`}
            />
            <span>Round-robin</span>
          </label>
          <Button
            icon="add"
            variant="ghost"
            size="sm"
            onClick={() => setShowModelSelect(true)}
            disabled={!enabled}
            title={`Add ${cap.label} model`}
          >
            Add Model
          </Button>
        </div>
      </div>

      {/* Model pool table when custom models are configured */}
      {models.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-lg border border-border-subtle">
          <table className="tabular-nums w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border-subtle bg-field uppercase tracking-wide text-text-muted">
                <th className="w-10 px-3 py-1.5 font-medium text-right">#</th>
                <th className="px-3 py-1.5 font-medium">Model</th>
                <th className="w-20 px-3 py-1.5 font-medium text-center">Order</th>
                <th className="w-10 px-3 py-1.5 font-medium text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {models.map((model, index) => (
                <tr key={`${model}-${index}`} className="hover:bg-surface-2 transition-colors">
                  <td className="px-3 py-1.5 text-right text-text-muted text-xs tabular-nums">
                    {index + 1}
                  </td>
                  <td className="px-3 py-1.5 text-text-main">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="truncate font-mono">{model}</span>
                      <CapacityBadges caps={getCaps?.(model)} />
                      {model === DEFAULT_FALLBACK_MODEL && (
                        <Badge variant="success">
                          free default
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-1.5 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMove(index, -1)}
                        disabled={!enabled || index === 0}
                        aria-label={`Move ${model} up`}
                        className={`p-1 rounded-md transition-colors ${
                          !enabled || index === 0
                            ? "text-text-muted/20 cursor-not-allowed"
                            : "text-text-muted hover:text-text-main hover:bg-surface-2"
                        }`}
                        title="Move up"
                      >
                        <span className="material-symbols-outlined text-[16px] leading-none">arrow_upward</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(index, 1)}
                        disabled={!enabled || index === models.length - 1}
                        aria-label={`Move ${model} down`}
                        className={`p-1 rounded-md transition-colors ${
                          !enabled || index === models.length - 1
                            ? "text-text-muted/20 cursor-not-allowed"
                            : "text-text-muted hover:text-text-main hover:bg-surface-2"
                        }`}
                        title="Move down"
                      >
                        <span className="material-symbols-outlined text-[16px] leading-none">arrow_downward</span>
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemove(index)}
                      disabled={!enabled}
                      aria-label={`Remove ${model}`}
                      className={`p-1 rounded-md transition-colors ${
                        !enabled
                          ? "text-text-muted/20 cursor-not-allowed"
                          : "text-text-muted hover:text-danger hover:bg-danger/10"
                      }`}
                      title="Remove model"
                    >
                      <span className="material-symbols-outlined text-[16px] leading-none">close</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModelSelect && (
        <InlineModelSelect
          isOpen={showModelSelect}
          onClose={() => setShowModelSelect(false)}
          onSelect={handleAdd}
          onDeselect={handleDeselect}
          activeProviders={activeProviders}
          title={`Add ${cap.label} Model`}
          addedModelValues={models}
          capFilter={cap.key}
          closeOnSelect={false}
        />
      )}
    </div>
  );
}

function ModelItem({ id, index, model, isFirst, isLast, onEdit, onMoveUp, onMoveDown, onRemove }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    // no transition: prevents the CSS settle animation fighting React's re-render on drop
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 999 : undefined,
  };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(model);
  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== model) onEdit(trimmed);
    else setDraft(model);
    setEditing(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") commit();
    if (e.key === "Escape") { setDraft(model); setEditing(false); }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex min-w-0 items-center gap-2 rounded-lg border border-border bg-surface-2 px-2 py-2 hover:bg-surface-3 transition-colors ${isDragging ? "ring-1 ring-primary/30" : ""}`}
    >
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        type="button"
        aria-label={`Reorder ${model}`}
        className="cursor-grab touch-none p-0.5 rounded-md text-text-muted hover:text-text-main active:cursor-grabbing shrink-0"
        title="Drag to reorder"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="9" cy="4" r="2"/><circle cx="15" cy="4" r="2"/>
          <circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/>
          <circle cx="9" cy="20" r="2"/><circle cx="15" cy="20" r="2"/>
        </svg>
      </button>

      {/* Index badge */}
      <span className="text-xs tabular-nums font-medium text-text-muted w-4 text-center shrink-0">{index + 1}</span>

      {/* Inline editable model value */}
      {editing ? (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 rounded-md border border-primary/40 bg-surface px-1.5 py-0.5 font-mono text-xs text-text-main outline-none"
        />
      ) : (
        <button
          type="button"
          className="min-w-0 flex-1 cursor-text truncate rounded-md px-1.5 py-0.5 text-left font-mono text-xs text-text-main hover:bg-surface-2 focus-visible:outline-primary-ink"
          onClick={() => setEditing(true)}
          title="Edit model ID"
          aria-label={`Edit ${model}`}
        >
          {model}
        </button>
      )}

      {/* Priority arrows */}
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={isFirst}
          aria-label={`Move ${model} up`}
          className={`p-0.5 rounded-md ${isFirst ? "text-text-muted/20 cursor-not-allowed" : "text-text-muted hover:text-text-main hover:bg-surface-2"}`}
          title="Move up"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_upward</span>
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={isLast}
          aria-label={`Move ${model} down`}
          className={`p-0.5 rounded-md ${isLast ? "text-text-muted/20 cursor-not-allowed" : "text-text-muted hover:text-text-main hover:bg-surface-2"}`}
          title="Move down"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_downward</span>
        </button>
      </div>

      {/* Remove */}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${model}`}
        className="p-0.5 hover:bg-danger/10 rounded-md text-text-muted hover:text-danger transition-colors"
        title="Remove"
      >
        <span className="material-symbols-outlined text-[16px]">close</span>
      </button>
    </div>
  );
}

function ComboFormModal({ isOpen, onClose, onSave, activeProviders }) {
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [notes, setNotes] = useState("");
  const [models, setModels] = useState([]);
  const [showModelSelect, setShowModelSelect] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState("");
  const [modelAliases, setModelAliases] = useState({});

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Use stable index-based IDs so duplicates and similar names are handled correctly
  const modelItems = models.map((model, i) => ({ uid: `item-${i}`, model }));

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = modelItems.findIndex((m) => m.uid === active.id);
      const newIndex = modelItems.findIndex((m) => m.uid === over.id);
      if (oldIndex !== -1 && newIndex !== -1) {
        setModels((prev) => arrayMove(prev, oldIndex, newIndex));
      }
    }
  };

  const fetchModalData = async () => {
    try {
      const aliasesRes = await fetch("/api/models/alias");
      if (!aliasesRes.ok) return;
      const aliasesData = await aliasesRes.json();
      setModelAliases(aliasesData.aliases || {});
    } catch (error) {
      console.error("Error fetching modal data:", error);
    }
  };

  useEffect(() => {
    if (isOpen) fetchModalData();
  }, [isOpen]);

  const validateName = (value) => {
    const error = validateComboAlias(value);
    setNameError(error);
    return !error;
  };

  const handleNameChange = (e) => {
    const value = e.target.value;
    setName(value);
    if (value) validateName(value);
    else setNameError("");
  };

  const handleAddModel = (model) => {
    if (!models.includes(model.value)) {
      setModels([...models, model.value]);
    }
  };

  const handleDeselectModel = (model) => {
    setModels(models.filter((m) => m !== model.value));
  };

  const handleRemoveModel = (index) => {
    setModels(models.filter((_, i) => i !== index));
  };

  const handleMoveUp = (index) => {
    if (index === 0) return;
    const newModels = [...models];
    [newModels[index - 1], newModels[index]] = [newModels[index], newModels[index - 1]];
    setModels(newModels);
  };

  const handleMoveDown = (index) => {
    if (index === models.length - 1) return;
    const newModels = [...models];
    [newModels[index], newModels[index + 1]] = [newModels[index + 1], newModels[index]];
    setModels(newModels);
  };

  const handleSave = async () => {
    if (!validateName(name)) return;
    setSaving(true);
    await onSave({ name: name.trim(), models, displayName: displayName.trim(), notes });
    setSaving(false);
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Create Combo"
      >
        <div className="flex flex-col gap-3">
          {/* Name */}
          <div>
            <Input
              label="Alias"
              value={name}
              onChange={handleNameChange}
              placeholder="my-combo"
              error={nameError}
            />
            <p className="text-xs text-text-muted mt-1">
              Only letters, numbers, -, _ and . allowed
            </p>
          </div>

          <Input label="Name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Optional display name" />
          <label className="text-sm font-medium">Notes
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} placeholder="Optional notes" className="mt-1 w-full rounded-lg border border-border bg-surface p-2 text-sm" />
          </label>

          {/* Models */}
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-2 block">Models</label>

            {models.length === 0 ? (
              <div className="text-center py-4 border border-dashed border-border-subtle rounded-lg bg-surface-2">
                <span className="material-symbols-outlined text-text-muted text-[18px] mb-1">layers</span>
                <p className="text-xs text-text-muted">No models added yet</p>
              </div>
            ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
              <SortableContext items={modelItems.map((m) => m.uid)} strategy={verticalListSortingStrategy}>
                <div className="flex max-h-[55vh] min-w-0 flex-col gap-1 overflow-y-auto sm:max-h-[350px]">
                  {modelItems.map(({ uid, model }, index) => (
                    <ModelItem
                      key={uid}
                      id={uid}
                      index={index}
                      model={model}
                      isFirst={index === 0}
                      isLast={index === modelItems.length - 1}
                      onEdit={(newVal) => {
                        const updated = [...models];
                        updated[index] = newVal;
                        setModels(updated);
                      }}
                      onMoveUp={() => handleMoveUp(index)}
                      onMoveDown={() => handleMoveDown(index)}
                      onRemove={() => handleRemoveModel(index)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
            )}

            {/* Add Model button */}
            <button
              onClick={() => setShowModelSelect(true)}
              className="w-full mt-2 py-2 border border-dashed border-border-subtle rounded-lg text-xs text-text-main font-medium hover:text-text-main hover:border-primary/50 transition-colors flex items-center justify-center gap-1"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              Add Model
            </button>
            {/* Inline model picker */}
            {showModelSelect && (
              <InlineModelSelect
                isOpen={showModelSelect}
                onClose={() => setShowModelSelect(false)}
                onSelect={handleAddModel}
                onDeselect={handleDeselectModel}
                activeProviders={activeProviders}
                modelAliases={modelAliases}
                title="Add Model to Combo"
                addedModelValues={models}
                closeOnSelect={false}
              />
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <Button onClick={onClose} variant="ghost" fullWidth size="sm">
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              fullWidth
              size="sm"
              disabled={!name.trim() || !!nameError || saving}
            >
              {saving ? "Saving..." : "Create"}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
