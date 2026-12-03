"use client";

import { useState } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { restrictToVerticalAxis, restrictToParentElement } from "@dnd-kit/modifiers";
import { Button, CapacityBadges } from "@/shared/components";
import { InlineModelSelect } from "@/shared/components/ModelSelectModal";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { AI_PROVIDERS, resolveProviderId } from "@/shared/constants/providers";
import { aggregateComboCapabilities } from "open-sse/providers/capabilities.js";

function getResultForModel(results, model) {
  if (!results) return undefined;
  if (Array.isArray(results)) {
    return results.find((r) => r && r.model === model);
  }
  return Object.hasOwn(results, model) ? results[model] : undefined;
}

function SortableModelRow({
  id,
  model,
  index,
  caps,
  result,
  isTesting,
  disabled,
  onTest,
  onRemove,
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useSortable({
    id,
    disabled,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 999 : undefined,
  };

  const providerId = typeof model === "string" && model.includes("/") ? resolveProviderId(model.split("/", 1)[0]) : null;
  const provider = providerId && Object.hasOwn(AI_PROVIDERS, providerId) ? AI_PROVIDERS[providerId] : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex min-w-0 flex-col rounded-md bg-surface-2 px-2 py-2 hover:bg-surface-3 sm:px-3 transition-colors ${
        isDragging ? " ring-1 ring-primary/30" : ""
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          type="button"
          disabled={disabled}
          className="shrink-0 touch-none cursor-grab rounded p-0.5 text-text-muted hover:text-text-main active:cursor-grabbing focus-visible:outline-primary-ink disabled:cursor-not-allowed disabled:opacity-30"
          title="Drag to reorder"
          aria-label={`Reorder ${model}`}
          onClick={(e) => e.stopPropagation()}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">drag_indicator</span>
        </button>

        <span className="min-w-4 shrink-0 select-none text-center font-mono text-xs text-text-muted">{index + 1}</span>
        {provider ? (
          <ProviderIcon
            key={providerId}
            providerId={providerId}
            alt=""
            size={16}
            className="shrink-0 rounded-sm object-contain text-primary-ink"
            fallbackText={provider.textIcon || providerId.slice(0, 2).toUpperCase()}
          />
        ) : (
          <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[16px] text-primary-ink">
            {providerId ? "dns" : "hub"}
          </span>
        )}

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 max-w-full break-all font-mono text-xs text-text-main sm:text-sm" title={model}>
            {model}
          </span>
          <CapacityBadges caps={caps} className="min-w-0 max-w-full flex-wrap" />
        </div>

        {/* Right side buttons */}
        <div className="flex shrink-0 items-center gap-1">
          {result && (
            <span title={result.ok ? "Check passed" : "Check failed"} className={`size-2 rounded-full ${result.ok ? "bg-success" : "bg-danger"}`}>
              <span className="sr-only">{result.ok ? "Check passed" : "Check failed"}</span>
            </span>
          )}
          {result?.latencyMs != null && !isTesting && (
            <span className={`text-xs tabular-nums ${result.ok ? "text-text-muted" : "text-danger-ink"}`} title="Response time">
              {result.latencyMs}ms
            </span>
          )}
          {/* Test button */}
          <button
            type="button"
            onClick={(e) => onTest(model, index, e)}
            disabled={isTesting}
            aria-label={`Test ${model}`}
            title={isTesting ? "Testing..." : "Test"}
            className="rounded-md p-1 text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main focus-visible:outline-primary-ink disabled:opacity-40"
          >
            <span
              aria-hidden="true"
              className={`material-symbols-outlined text-[16px] leading-none ${isTesting ? "animate-spin" : ""}`}
              style={isTesting ? { animation: "spin 1s linear infinite" } : undefined}
            >
              {isTesting ? "progress_activity" : "play_arrow"}
            </span>
          </button>

          {/* Remove button */}
          <button
            type="button"
            onClick={(e) => onRemove(index, e)}
            disabled={disabled}
            aria-label={`Remove ${model}`}
            title="Remove"
            className="rounded-md p-1 text-text-muted transition-colors hover:bg-danger/10 hover:text-danger focus-visible:outline-primary-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px] leading-none">close</span>
          </button>
        </div>
      </div>

      {/* Full error text if failed */}
      {result && result.ok === false && result.error && (
        <div className="mt-1.5 w-full whitespace-pre-wrap break-words text-xs text-danger-ink">
          {typeof result.error === "string" ? result.error : JSON.stringify(result.error, null, 2)}
        </div>
      )}
    </div>
  );
}

export default function ComboModelList({
  models = [],
  kind = "llm",
  onChange,
  activeProviders,
  getCaps,
  comboByName = {},
  results = {},
  onResult,
  disabled = false,
}) {
  const [showModelSelect, setShowModelSelect] = useState(false);
  const [testingMap, setTestingMap] = useState({});

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const modelList = Array.isArray(models) ? models : [];
  const modelItems = modelList.map((model, i) => ({ uid: `item-${i}`, model, index: i }));

  const handleDragEnd = (event) => {
    if (disabled) return;
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = modelItems.findIndex((m) => m.uid === active.id);
      const newIndex = modelItems.findIndex((m) => m.uid === over.id);
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        onChange?.(arrayMove(modelList, oldIndex, newIndex));
      }
    }
  };

  const handleRemove = (index, e) => {
    e?.stopPropagation?.();
    if (disabled) return;
    onChange?.(modelList.filter((_, i) => i !== index));
  };

  const handleSelectModel = (modelObj) => {
    if (disabled) return;
    const val = modelObj?.value || modelObj?.name || modelObj;
    if (!val || typeof val !== "string") return;
    if (!modelList.includes(val)) {
      onChange?.([...modelList, val]);
    }
  };

  const handleDeselectModel = (modelObj) => {
    if (disabled) return;
    const val = modelObj?.value || modelObj?.name || modelObj;
    if (!val || typeof val !== "string") return;
    onChange?.(modelList.filter((m) => m !== val));
  };

  const handleTest = async (model, index, e) => {
    e?.stopPropagation?.();
    const testKey = `${model}-${index}`;
    if (testingMap[testKey]) return;
    setTestingMap((prev) => ({ ...prev, [testKey]: true }));
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, kind }),
      });
      const data = await res.json();
      onResult?.(model, {
        ok: Boolean(data?.ok),
        latencyMs: data?.latencyMs ?? null,
        error: data?.error,
      });
    } catch (err) {
      onResult?.(model, {
        ok: false,
        latencyMs: null,
        error: err?.message || String(err),
      });
    } finally {
      setTestingMap((prev) => {
        const next = { ...prev };
        delete next[testKey];
        return next;
      });
    }
  };

  const getModelCaps = (modelId) => {
    if (comboByName && comboByName[modelId]) {
      return aggregateComboCapabilities(comboByName[modelId], comboByName, getCaps);
    }
    return getCaps?.(modelId);
  };

  return (
    <div
      className="flex min-w-0 flex-col gap-2"
      onClick={(e) => e.stopPropagation()}
    >
      {modelList.length === 0 ? (
        <div className="py-4 px-3 text-center rounded-lg border border-dashed border-border-subtle bg-surface-2">
          <span className="material-symbols-outlined text-text-muted text-[18px] mb-1 block">layers</span>
          <p className="text-xs text-text-muted">No models yet</p>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        >
          <SortableContext
            items={modelItems.map((m) => m.uid)}
            strategy={verticalListSortingStrategy}
          >
            <div className="flex min-w-0 flex-col gap-1.5">
              {modelItems.map(({ uid, model, index }) => (
                <SortableModelRow
                  key={uid}
                  id={uid}
                  model={model}
                  index={index}
                  caps={getModelCaps(model)}
                  result={getResultForModel(results, model)}
                  isTesting={Boolean(testingMap[`${model}-${index}`])}
                  disabled={disabled}
                  onTest={handleTest}
                  onRemove={handleRemove}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <Button
        type="button"
        variant="secondary"
        icon="add"
        fullWidth
        onClick={(e) => {
          e.stopPropagation();
          setShowModelSelect((prev) => !prev);
        }}
        disabled={disabled}
        className="mt-1 h-10 rounded-lg bg-field"
      >
        Add Model
      </Button>

      {/* Inline model picker */}
      {showModelSelect && (
        <div onClick={(e) => e.stopPropagation()}>
          <InlineModelSelect
            isOpen={showModelSelect}
            onClose={() => setShowModelSelect(false)}
            onSelect={handleSelectModel}
            onDeselect={handleDeselectModel}
            activeProviders={activeProviders}
            title="Add Model"
            kindFilter={kind}
            addedModelValues={modelList}
            closeOnSelect={false}
          />
        </div>
      )}
    </div>
  );
}
