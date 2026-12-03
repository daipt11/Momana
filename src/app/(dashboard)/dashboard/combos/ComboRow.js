"use client";

import { useState } from "react";
import Link from "next/link";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Badge, Button, Card, Input, SegmentedControl, SmartPolicyModal } from "@/shared/components";
import { InlineModelSelect } from "@/shared/components/ModelSelectModal";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { resolveProviderId, AI_PROVIDERS } from "@/shared/constants/providers";
import { aggregateComboCapabilities } from "open-sse/providers/capabilities.js";
import ComboModelList from "./ComboModelList";
import { checkAll } from "./checkAll";
import { validateComboAlias } from "./comboRowHelpers";

const STRATEGY_OPTIONS = [
  { value: "fallback", label: "Fallback · try in order" },
  { value: "round-robin", label: "Round Robin · rotate" },
  { value: "smart", label: "Smart Router · System One" },
  { value: "fusion", label: "Fusion · panel + judge" },
];

function getPolicyBadgeLabel(strategy = {}) {
  const policy = strategy.smartPolicy || (strategy.sessionSticky === false ? "per-turn" : "smart");
  if (policy === "strict") return "Strict Lock";
  if (policy === "per-turn") return "Per-Turn";
  if (policy === "custom") {
    const raw = strategy.confidenceThreshold;
    const pct = Math.round((raw || 0.8) * (raw && raw <= 1 ? 100 : 1));
    return `Custom (≥${pct || 80}%)`;
  }
  return "Smart (≥80%)";
}

const fmtK = (n) => {
  if (!n) return "?";
  if (n >= 1000000) {
    const m = n / 1000000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  return `${Math.round(n / 1000)}k`;
};

function getRouterModelStatus(routerModel, activeProviders) {
  const effectiveModel = (typeof routerModel === "string" && routerModel.trim())
    ? routerModel.trim()
    : "oc/jev-1.13-free";
  const slashIdx = effectiveModel.indexOf("/");
  const prefix = slashIdx !== -1 ? effectiveModel.slice(0, slashIdx) : effectiveModel;
  const providerId = resolveProviderId(prefix);
  const providerDef = AI_PROVIDERS[providerId];
  const isNoAuth = !!providerDef?.noAuth;

  if (isNoAuth) {
    return { ready: true, label: "Ready (Free)", providerId };
  }

  const isConnected = (activeProviders || []).some((c) => c.provider === providerId && c.isActive !== false);
  if (isConnected) {
    return { ready: true, label: "Connected", providerId };
  }

  return { ready: false, label: "Not configured", providerId };
}

export default function ComboRow({ combo, reorderDisabled, getCaps, comboByName = {}, activeProviders = [], onSave, onModelsChange, onDelete, strategy = {}, onSetStrategy }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: combo.id, disabled: reorderDisabled });
  const { copied, copy } = useCopyToClipboard();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: "", displayName: "", notes: "" });
  const [aliasError, setAliasError] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [updatingModels, setUpdatingModels] = useState(false);
  const [checking, setChecking] = useState(false);
  const [results, setResults] = useState({});
  const [showJudgeSelect, setShowJudgeSelect] = useState(false);
  const [showRouterSelect, setShowRouterSelect] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const kind = combo.kind || "llm";
  const current = strategy.fallbackStrategy || "fallback";
  const judge = strategy.judgeModel || "";
  const routerModel = strategy.routerModel || "";
  const isFusion = current === "fusion";
  const isSmart = current === "smart";
  const busy = saving || updatingModels || checking;
  // getCaps carries the server catalog's limits instead of generic patterns.
  const comboCaps = aggregateComboCapabilities(combo.models, comboByName, getCaps);
  const detailsId = `combo-${combo.id}-models`;

  const beginEdit = () => {
    setDraft({ name: combo.name, displayName: combo.displayName || "", notes: combo.notes || "" });
    setAliasError("");
    setError("");
    setEditing(true);
  };

  const cancelEdit = () => {
    if (saving) return;
    setEditing(false);
    setError("");
    setAliasError("");
  };

  const save = async (event) => {
    event.preventDefault();
    if (saving) return;
    const validationError = validateComboAlias(draft.name);
    setAliasError(validationError);
    if (validationError) return;
    setSaving(true);
    setError("");
    try {
      await onSave({ name: draft.name.trim(), displayName: draft.displayName.trim(), notes: draft.notes });
      setEditing(false);
    } catch (err) {
      setError(err.message || "Failed to update combo");
    } finally {
      setSaving(false);
    }
  };

  const changeModels = async (models) => {
    setUpdatingModels(true);
    setError("");
    try {
      await onModelsChange(models);
    } catch (err) {
      setError(err.message || "Failed to update models");
    } finally {
      setUpdatingModels(false);
    }
  };

  const runChecks = async () => {
    setExpanded(true);
    setChecking(true);
    setResults({});
    setError("");
    try {
      const rows = await checkAll(combo.models, kind);
      setResults(Object.fromEntries(rows.map((row) => [row.model, row])));
    } catch (err) {
      setError(err.message || "Failed to check models");
    } finally {
      setChecking(false);
    }
  };

  const toggleFromHeader = (event) => {
    if (event.target.closest("button, input, textarea, select, a, label, [role='button']")) return;
    setExpanded((prev) => !prev);
  };

  return (
    <div ref={setNodeRef} className="min-w-0" style={{ transform: CSS.Transform.toString(transform), transition }}>
    <Card padding="none" className={`min-w-0 p-4 sm:p-6 ${expanded ? "border-primary/60!" : ""}`}>
      {editing ? (
        <form onSubmit={save} onKeyDown={(event) => {
          if (event.key === "Escape") { event.preventDefault(); cancelEdit(); }
        }}>
          <fieldset disabled={saving} className="grid min-w-0 grid-cols-1 items-start gap-2 lg:grid-cols-3">
            <Input label="Name" aria-label="Name" autoFocus value={draft.displayName} onChange={(event) => setDraft({ ...draft, displayName: event.target.value })} placeholder="Optional display name" />
            <Input label="Alias" aria-label="Alias" value={draft.name} onChange={(event) => {
              setDraft({ ...draft, name: event.target.value });
              setAliasError(validateComboAlias(event.target.value));
            }} error={aliasError} />
            <Input label="Notes" aria-label="Notes" value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} placeholder="Optional notes" />
            <div className="flex gap-2 lg:col-span-3">
              <Button type="submit" size="sm" loading={saving} disabled={!!aliasError}>Save</Button>
              <Button type="button" size="sm" variant="ghost" onClick={cancelEdit}>Cancel</Button>
            </div>
          </fieldset>
        </form>
      ) : (
        <div className="flex min-w-0 cursor-pointer flex-wrap items-center gap-2" onClick={toggleFromHeader}>
          <button type="button" {...attributes} {...listeners} disabled={reorderDisabled || busy} aria-label={`Reorder ${combo.name}`} className="shrink-0 touch-none cursor-grab text-text-muted hover:text-text-main disabled:opacity-50"><span className="material-symbols-outlined text-[16px]">drag_indicator</span></button>
          <button type="button" onClick={() => setExpanded((prev) => !prev)} aria-expanded={expanded} aria-controls={detailsId} aria-label={`${expanded ? "Collapse" : "Expand"} ${combo.name}`} className="shrink-0 rounded-md p-1 text-text-muted hover:bg-surface-2 hover:text-text-main transition-colors">
            <span className="material-symbols-outlined text-[18px]">{expanded ? "expand_less" : "expand_more"}</span>
          </button>
          <div className="min-w-0 flex-1 sm:min-w-24">
            {(() => {
              const hasDistinctDisplayName = Boolean(
                combo.displayName && combo.displayName.trim() && combo.displayName.trim() !== combo.name
              );
              return (
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 lg:flex-nowrap">
                  {hasDistinctDisplayName ? (
                    <>
                      <span className="min-w-0 truncate font-heading text-lg font-semibold text-text-main" title={combo.displayName}>
                        {combo.displayName}
                      </span>
                      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-text-muted">
                        <code className="font-mono text-xs [overflow-wrap:anywhere] sm:truncate" title={combo.name}>{combo.name}</code>
                        <button type="button" onClick={() => copy(combo.name, combo.id)} className="inline-flex size-7 shrink-0 items-center justify-center rounded-[6px] hover:bg-surface-2 hover:text-text-main transition-colors" title={copied === combo.id ? "Copied" : "Copy combo alias"} aria-label={`Copy alias ${combo.name}`}>
                          <span className="material-symbols-outlined text-[16px]">{copied === combo.id ? "check" : "content_copy"}</span>
                        </button>
                      </span>
                    </>
                  ) : (
                    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                      <code className="min-w-0 font-mono text-sm font-semibold text-primary-ink [overflow-wrap:anywhere] sm:truncate" title={combo.name}>
                        {combo.name}
                      </code>
                      <button type="button" onClick={() => copy(combo.name, combo.id)} className="inline-flex size-7 shrink-0 items-center justify-center rounded-[6px] text-text-muted hover:bg-surface-2 hover:text-text-main transition-colors" title={copied === combo.id ? "Copied" : "Copy combo alias"} aria-label={`Copy alias ${combo.name}`}>
                        <span className="material-symbols-outlined text-[16px]">{copied === combo.id ? "check" : "content_copy"}</span>
                      </button>
                    </span>
                  )}
                  {kind !== "llm" && <Badge>{kind}</Badge>}
                </div>
              );
            })()}
            {combo.notes && <p className="mt-0.5 truncate text-xs text-text-muted" title={combo.notes}>{combo.notes}</p>}
          </div>
          <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between">
            <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-text-muted">{combo.models.length} {combo.models.length === 1 ? "model" : "models"}</span>
            <div className="flex shrink-0 items-center gap-0.5">
              <button type="button" onClick={runChecks} disabled={busy || !combo.models.length} className="inline-flex size-8 items-center justify-center rounded-[6px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main disabled:opacity-50" title="Check all models" aria-label={`Check all models in ${combo.name}`} aria-busy={checking}>
                <span className={`material-symbols-outlined text-[18px] ${checking ? "animate-spin" : ""}`}>{checking ? "progress_activity" : "fact_check"}</span>
              </button>
              <button type="button" onClick={beginEdit} disabled={busy} className="inline-flex size-8 items-center justify-center rounded-[6px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main disabled:opacity-50" title="Edit combo" aria-label={`Edit ${combo.name}`}>
                <span className="material-symbols-outlined text-[18px]">edit</span>
              </button>
              <button type="button" onClick={onDelete} disabled={busy} className="inline-flex size-8 items-center justify-center rounded-[6px] text-text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50" title="Delete combo" aria-label={`Delete ${combo.name}`}>
                <span className="material-symbols-outlined text-[18px]">delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {!editing && (
        <div role="group" aria-label={`Routing strategy for ${combo.name}`} className="mt-4 min-w-0">
          <SegmentedControl
            options={STRATEGY_OPTIONS}
            value={current}
            onChange={(fallbackStrategy) => onSetStrategy({ fallbackStrategy })}
            className="grid! grid-cols-2 md:grid-cols-4 [&>button]:h-auto [&>button]:min-h-9 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs"
          />
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}

      {/* Fusion: judge picker (Auto = first model) */}
      {isFusion && (
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-text-muted">Judge</span>
          <button
            type="button"
            onClick={() => setShowJudgeSelect(true)}
            className="inline-flex max-w-full items-center gap-1 rounded-md border border-dashed border-primary/40 px-2 py-0.5 text-xs text-text-main hover:border-primary hover:bg-surface-2 transition-colors"
            title="Pick the model that fuses panel answers"
          >
            <span className="material-symbols-outlined text-[16px]">gavel</span>
            <span className="truncate">
              {judge ? (
                <code className="font-mono">{judge}</code>
              ) : (
                <>
                  <span>Auto: </span>
                  {combo.models[0] ? <code className="font-mono">{combo.models[0]}</code> : <span>first model</span>}
                </>
              )}
            </span>
          </button>
          {judge && (
            <button
              type="button"
              onClick={() => onSetStrategy({ judgeModel: "" })}
              aria-label="Reset judge to Auto"
              className="p-0.5 rounded-md text-text-muted hover:text-danger hover:bg-danger/10 transition-colors"
              title="Reset judge to Auto"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          )}
        </div>
      )}
      {/* Smart: System One router picker and policy modal trigger */}
      {isSmart && (() => {
        const routerStatus = getRouterModelStatus(routerModel, activeProviders);
        const policyLabel = getPolicyBadgeLabel(strategy);
        return (
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-text-muted">Router</span>
            <button
              type="button"
              onClick={() => setShowRouterSelect(true)}
              className="inline-flex max-w-full items-center gap-1 rounded-md border border-dashed border-primary/40 px-2 py-0.5 text-xs text-text-main hover:border-primary hover:bg-surface-2 transition-colors"
              title="Pick the System One model that decides model routing"
            >
              <span className="material-symbols-outlined text-[16px]">psychology</span>
              <span className="truncate">
                {routerModel ? (
                  <code className="font-mono">{routerModel}</code>
                ) : (
                  <>
                    <span>Auto: </span>
                    <code className="font-mono">oc/jev-1.13-free</code>
                  </>
                )}
              </span>
            </button>
            {routerStatus.ready ? (
              <Badge variant="success" size="md" dot>{routerStatus.label}</Badge>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Badge variant="error" size="md" dot>{routerStatus.label}</Badge>
                <Link
                  href={`/dashboard/media-providers/systemone/${routerStatus.providerId}`}
                  className="text-xs text-text-main hover:underline font-medium"
                  title="Configure in Media Providers"
                >
                  Configure
                </Link>
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowPolicyModal(true)}
              className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-2 px-2 py-0.5 text-xs text-text-main hover:border-primary/50 hover:bg-surface-2 transition-colors"
              title="Configure routing policy and prompt cache retention"
            >
              <span className="material-symbols-outlined text-[16px] text-text-muted">tune</span>
              <span className="font-medium">{policyLabel}</span>
            </button>
            {routerModel && (
              <button
                type="button"
                onClick={() => onSetStrategy({ routerModel: "" })}
                aria-label="Reset router to Auto"
                className="p-0.5 rounded-md text-text-muted hover:text-danger hover:bg-danger/10 transition-colors"
                title="Reset router to Auto"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}
          </div>
        );
      })()}

      {expanded && (
        <div id={detailsId} className="mt-4 min-w-0 border-t border-border pt-4">
          <p className="mb-2 text-xs tabular-nums text-text-muted">ctx {fmtK(comboCaps?.contextWindow)} · max {fmtK(comboCaps?.maxOutput)}</p>
          <ComboModelList
            models={combo.models}
            kind={kind}
            onChange={changeModels}
            activeProviders={activeProviders}
            getCaps={getCaps}
            comboByName={comboByName}
            results={results}
            onResult={(modelId, result) => setResults((prev) => ({ ...prev, [modelId]: result }))}
            disabled={busy || editing}
          />
        </div>
      )}

      {/* Judge model picker (single-select; combo members make natural judges too) */}
      {showJudgeSelect && (
        <InlineModelSelect
          isOpen={showJudgeSelect}
          onClose={() => setShowJudgeSelect(false)}
          onSelect={(m) => { onSetStrategy({ judgeModel: m?.value || "" }); setShowJudgeSelect(false); }}
          activeProviders={activeProviders}
          title="Select Judge Model"
          addedModelValues={judge ? [judge] : []}
          closeOnSelect={true}
        />
      )}

      {/* System One Router model picker (single-select from systemone kind) */}
      {showRouterSelect && (
        <InlineModelSelect
          isOpen={showRouterSelect}
          onClose={() => setShowRouterSelect(false)}
          onSelect={(m) => { onSetStrategy({ routerModel: m?.value || "" }); setShowRouterSelect(false); }}
          activeProviders={activeProviders}
          title="Select System One Router Model"
          kindFilter="systemone"
          addedModelValues={routerModel ? [routerModel] : []}
          closeOnSelect={true}
        />
      )}

      {/* Smart Router Policy Settings Modal */}
      {showPolicyModal && (
        <SmartPolicyModal
          isOpen={showPolicyModal}
          onClose={() => setShowPolicyModal(false)}
          comboName={combo.name}
          currentPolicy={strategy.smartPolicy || (strategy.sessionSticky === false ? "per-turn" : "smart")}
          currentThreshold={strategy.confidenceThreshold ?? 80}
          onSave={onSetStrategy}
        />
      )}
    </Card>
    </div>
  );
}
