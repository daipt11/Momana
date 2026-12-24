"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Badge, Button, Card, Input, SegmentedControl, SmartPolicyModal } from "@/shared/components";
import { InlineModelSelect } from "@/shared/components/ModelSelectModal";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { resolveProviderId, AI_PROVIDERS } from "@/shared/constants/providers";
import { aggregateComboCapabilities } from "open-sse/providers/capabilities.js";
import { DEFAULT_LATENCY_THRESHOLD_MS } from "open-sse/services/latencyRouter.js";
import ComboModelList from "./ComboModelList";
import { checkAll } from "./checkAll";
import { validateComboAlias } from "./comboRowHelpers";

export const STRATEGY_OPTIONS = [
  { value: "fallback", label: "Fallback", variant: "primary", description: "Tries models in order and moves to the next on rate limits or errors." },
  { value: "round-robin", label: "Round Robin", badge: "Round-robin", description: "Rotates requests evenly across models in the chain." },
  { value: "smart", label: "Smart Router", description: "System One picks a route for each task with cache-aware stickiness." },
  { value: "fusion", label: "Fusion", badge: "Fusion with Judge", variant: "warning", description: "Queries models in parallel and synthesizes one answer via a judge (N+1 calls)." },
  { value: "latency", label: "Lowest Latency", badge: "Latency", description: "Stays on one model and switches to a clearly faster one when its time to first token goes above the threshold." },
];

const LATENCY_MODES = [
  { value: "passive", label: "Passive", description: "Measures real requests. When the current model is slow, the next request tries a model with no recent measurement. No extra calls." },
  { value: "active", label: "Active", description: "When the current model is slow, pings every model in the background (at most every 2 minutes, backing off up to 30 minutes while no faster model is found) and switches on the result. Each ping is a real call and uses quota." },
];

const sectionLabel = "text-xs font-medium uppercase tracking-wide text-text-muted";
const fieldLabel = "min-w-0 [&>label]:text-xs [&>label]:uppercase [&>label]:tracking-wide [&>label]:text-text-muted";
const iconButton = "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors focus-visible:outline-primary-ink disabled:opacity-50";

function getStrategy(strategy) {
  return STRATEGY_OPTIONS.find((option) => option.value === strategy?.fallbackStrategy) || STRATEGY_OPTIONS[0];
}

function getComboHealth(models, { checking, results = {} }) {
  if (checking) return { label: "Checking...", variant: "info" };
  const checked = Array.isArray(models) ? models.filter((model) => Object.hasOwn(results, model)) : [];
  if (!checked.length) return { label: "Not checked", variant: "neutral" };
  const failed = checked.filter((model) => !results[model].ok).length;
  if (failed) return { label: `${failed} failed`, variant: "error", hasResult: true };
  if (checked.length < models.length) return { label: `${checked.length}/${models.length} checked`, variant: "info", hasResult: true };
  return { label: "Healthy", variant: "success", hasResult: true };
}

export function ComboCard({ combo, selected, onSelect, strategy, status = {}, reorderDisabled }) {
  const disabled = reorderDisabled || status.saving || status.updatingModels || status.checking;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id: combo.id, disabled });
  const { label, badge = label, variant } = getStrategy(strategy);
  const health = getComboHealth(combo.models, status);
  const count = Array.isArray(combo.models) ? combo.models.length : 0;
  const name = combo.displayName?.trim() || combo.name;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative flex min-w-0 items-center rounded-xl border border-border pl-2 ${selected ? "bg-surface-2" : "bg-surface hover:bg-surface-2"}`}
    >
      {selected && <span aria-hidden="true" className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-primary" />}
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        disabled={disabled}
        aria-label={`Reorder ${combo.name}`}
        title="Drag to reorder"
        className={`${iconButton} touch-none cursor-grab hover:text-text-main active:cursor-grabbing`}
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">drag_indicator</span>
      </button>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-controls={selected ? "combo-editor" : undefined}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-3.5 text-left focus-visible:outline-primary-ink sm:py-4"
      >
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5">
          <span className="flex min-w-0 items-center gap-2">
            {health.hasResult && (
              <span title={health.label} className="flex shrink-0">
                <Badge variant={health.variant} dot className="size-auto bg-transparent p-0">
                  <span className="sr-only">{health.label}</span>
                </Badge>
              </span>
            )}
            <span className="truncate font-mono text-sm font-semibold text-text-main" title={name}>{name}</span>
          </span>
          <Badge variant={variant} className="whitespace-nowrap">{badge}</Badge>
          <span className="col-span-2 flex min-w-0 items-center gap-1.5 text-xs text-text-muted">
            <span className="shrink-0 tabular-nums">{count} {count === 1 ? "model" : "models"}</span>
            {count > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate font-mono" title={combo.models[0]}>{combo.models[0]}</span>
                {count > 1 && <span className="shrink-0 tabular-nums">+{count - 1}</span>}
              </>
            )}
          </span>
        </span>
        <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[18px] text-text-muted">chevron_right</span>
      </button>
    </li>
  );
}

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

export default function ComboEditor({ combo, selected, getCaps, comboByName = {}, activeProviders = [], onSave, onModelsChange, onDelete, strategy = {}, onSetStrategy, status = {}, setStatus, children }) {
  const { copied, copy } = useCopyToClipboard();
  const [draft, setDraft] = useState(null);
  const [aliasError, setAliasError] = useState("");
  const [error, setError] = useState("");
  const [showJudgeSelect, setShowJudgeSelect] = useState(false);
  const [showRouterSelect, setShowRouterSelect] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [showStrategyHelp, setShowStrategyHelp] = useState(false);
  const nameInputRef = useRef(null);

  if (!selected) return null;

  const kind = combo.kind || "llm";
  const { value: current, description } = getStrategy(strategy);
  const judge = strategy.judgeModel || "";
  const routerModel = strategy.routerModel || "";
  const isFusion = current === "fusion";
  const isSmart = current === "smart";
  const isLatency = current === "latency";
  const latencyMode = LATENCY_MODES.find((mode) => mode.value === strategy.latencyMode) || LATENCY_MODES[0];
  const latencyThreshold = strategy.latencyThresholdMs || DEFAULT_LATENCY_THRESHOLD_MS;
  const { saving, updatingModels, checking, results } = status;
  const busy = saving || updatingModels || checking;
  const details = { name: combo.name, displayName: combo.displayName || "", notes: combo.notes || "" };
  const fields = draft || details;
  const displayName = details.displayName.trim() || combo.name;
  const editing = draft !== null;
  const health = getComboHealth(combo.models, status);
  // getCaps carries the server catalog's limits instead of generic patterns.
  const comboCaps = aggregateComboCapabilities(combo.models, comboByName, getCaps);
  const formId = `combo-${combo.id}-details`;

  const beginEdit = () => {
    setDraft(details);
    setAliasError("");
    setError("");
    nameInputRef.current?.focus();
  };

  const editField = (key, value) => {
    if (!editing) setError("");
    setDraft({ ...fields, [key]: value });
    if (key === "name") setAliasError(validateComboAlias(value));
  };

  const cancelEdit = () => {
    if (saving) return;
    setDraft(null);
    setError("");
    setAliasError("");
  };

  const save = async (event) => {
    event.preventDefault();
    if (saving || !draft) return;
    const validationError = validateComboAlias(draft.name);
    setAliasError(validationError);
    if (validationError) return;
    setStatus({ saving: true });
    setError("");
    try {
      await onSave({ name: draft.name.trim(), displayName: draft.displayName.trim(), notes: draft.notes });
      setDraft(null);
    } catch (err) {
      setError(err.message || "Failed to update combo");
    } finally {
      setStatus({ saving: false });
    }
  };

  const changeModels = async (models) => {
    setStatus({ updatingModels: true });
    setError("");
    try {
      await onModelsChange(models);
    } catch (err) {
      setError(err.message || "Failed to update models");
    } finally {
      setStatus({ updatingModels: false });
    }
  };

  const runChecks = async () => {
    setStatus({ checking: true, results: {} });
    setError("");
    try {
      const rows = await checkAll(combo.models, kind);
      setStatus({ results: Object.fromEntries(rows.map((row) => [row.model, row])) });
    } catch (err) {
      setError(err.message || "Failed to check models");
    } finally {
      setStatus({ checking: false });
    }
  };

  return (
    <Card id="combo-editor" role="region" aria-labelledby="combo-editor-title" className="flex min-w-0 flex-col gap-6 p-4 sm:p-6">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-40 flex-1 items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-[20px] text-primary-ink">hub</span>
          <div className="min-w-0">
            <h2 id="combo-editor-title" className="break-words font-heading text-2xl font-semibold text-text-main">{displayName}</h2>
            <p className="text-xs text-text-muted">
              {displayName === combo.name ? "Routing and model chain" : <code className="break-all font-mono">{combo.name}</code>}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {kind !== "llm" && <Badge>{kind}</Badge>}
          <span role="status" className="inline-flex">
            <Badge variant={health.variant} dot={!!health.hasResult}>{health.label}</Badge>
          </span>
          <button type="button" onClick={() => copy(combo.name, combo.id)} className={`${iconButton} hover:bg-surface-2 hover:text-text-main`} title={copied === combo.id ? "Copied" : "Copy combo alias"} aria-label={copied === combo.id ? "Copied combo alias" : `Copy alias ${combo.name}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{copied === combo.id ? "check" : "content_copy"}</span>
          </button>
          <button type="button" onClick={runChecks} disabled={busy || editing || !combo.models.length} className={`${iconButton} hover:bg-surface-2 hover:text-text-main`} title="Check all models" aria-label={`Check all models in ${combo.name}`} aria-busy={!!checking}>
            <span aria-hidden="true" className={`material-symbols-outlined text-[18px] ${checking ? "animate-spin" : ""}`}>{checking ? "progress_activity" : "fact_check"}</span>
          </button>
          <button type="button" onClick={beginEdit} disabled={busy || editing} className={`${iconButton} hover:bg-surface-2 hover:text-text-main`} title="Edit combo" aria-label={`Edit ${combo.name}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">edit</span>
          </button>
          <button type="button" onClick={onDelete} disabled={busy || editing} className={`${iconButton} hover:bg-danger/10 hover:text-danger`} title="Delete combo" aria-label={`Delete ${combo.name}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">delete</span>
          </button>
        </div>
      </div>

      <form id={formId} onSubmit={save} onKeyDown={(event) => {
        if (editing && event.key === "Escape") { event.preventDefault(); cancelEdit(); }
      }}>
        <fieldset disabled={busy} className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
          <Input label="Display name" ref={nameInputRef} value={fields.displayName} onChange={(event) => editField("displayName", event.target.value)} placeholder={combo.name} className={fieldLabel} inputClassName="h-10 rounded-lg font-mono" />
          <Input label="Alias" hint="Model name clients send" required value={fields.name} onChange={(event) => editField("name", event.target.value)} error={aliasError} className={fieldLabel} inputClassName="h-10 rounded-lg font-mono" />
          <label className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
            <span className={sectionLabel}>Notes</span>
            <textarea
              value={fields.notes}
              onChange={(event) => editField("notes", event.target.value)}
              rows={2}
              placeholder="Optional notes"
              className="w-full resize-y rounded-lg border border-control-border bg-field px-3 py-2 text-sm text-text-main placeholder:text-text-subtle focus:border-primary-ink focus:outline-none focus:shadow-focus disabled:opacity-50"
            />
          </label>
        </fieldset>
        {error && <p role="alert" className="mt-2 text-xs text-danger-ink">{error}</p>}
      </form>

      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-center gap-1">
          <h3 id="combo-strategy" className={sectionLabel}>Routing Strategy</h3>
          <button
            type="button"
            onClick={() => setShowStrategyHelp((v) => !v)}
            aria-expanded={showStrategyHelp}
            aria-controls="combo-strategy-help"
            aria-label="How routing strategies work"
            title="How routing strategies work"
            className="flex rounded text-text-muted hover:text-text-main focus-visible:outline-primary-ink"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">help</span>
          </button>
        </div>
        {showStrategyHelp && (
          <dl id="combo-strategy-help" className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-xs text-text-muted sm:grid-cols-2">
            {STRATEGY_OPTIONS.map(({ value, label, description }) => (
              <div key={value}>
                <dt className="font-medium text-text-main">{label}</dt>
                <dd className="mt-0.5">{description}</dd>
              </div>
            ))}
          </dl>
        )}
        <fieldset aria-labelledby="combo-strategy" disabled={editing} className="min-w-0 disabled:opacity-60">
          <SegmentedControl
            options={STRATEGY_OPTIONS}
            value={current}
            onChange={(fallbackStrategy) => onSetStrategy({ fallbackStrategy })}
            className="grid! grid-cols-2 sm:grid-cols-5 [&>button]:h-auto [&>button]:min-h-9 [&>button]:px-1 [&>button]:py-1 [&>button]:text-xs"
          />
        </fieldset>
        <p className="text-sm leading-relaxed text-text-muted">{description}</p>

        {/* Fusion: judge picker (Auto = first model) */}
        {isFusion && (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-text-muted">Judge</span>
            <button
              type="button"
              onClick={() => setShowJudgeSelect(true)}
              className="inline-flex max-w-full items-center gap-1 rounded-md border border-dashed border-primary/40 px-2 py-0.5 text-xs text-text-main hover:border-primary hover:bg-surface-2 transition-colors"
              title="Pick the model that fuses panel answers"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">gavel</span>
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
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}
          </div>
        )}
        {/* Smart: System One router picker and policy modal trigger */}
        {isSmart && (() => {
          const routerStatus = getRouterModelStatus(routerModel, activeProviders);
          const policyLabel = getPolicyBadgeLabel(strategy);
          return (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-text-muted">Router</span>
              <button
                type="button"
                onClick={() => setShowRouterSelect(true)}
                className="inline-flex max-w-full items-center gap-1 rounded-md border border-dashed border-primary/40 px-2 py-0.5 text-xs text-text-main hover:border-primary hover:bg-surface-2 transition-colors"
                title="Pick the System One model that decides model routing"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">psychology</span>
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
                <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-text-muted">tune</span>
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
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">close</span>
                </button>
              )}
            </div>
          );
        })()}
        {/* Latency: measurement mode and switch threshold */}
        {isLatency && (
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1.5">
                <span className={sectionLabel}>Measurement</span>
                <SegmentedControl options={LATENCY_MODES} value={latencyMode.value} onChange={(value) => onSetStrategy({ latencyMode: value })} size="sm" />
              </div>
              <Input
                key={`${combo.id}-${latencyThreshold}`}
                label="Switch above (ms)"
                type="number"
                min={100}
                step={100}
                defaultValue={latencyThreshold}
                onBlur={async (event) => {
                  const input = event.target;
                  const ms = Number.parseInt(input.value, 10);
                  const changed = ms > 0 && ms !== latencyThreshold;
                  if (!changed || !(await onSetStrategy({ latencyThresholdMs: ms }))) input.value = latencyThreshold;
                }}
                className={`${fieldLabel} w-40`}
                inputClassName="h-8 rounded-lg font-mono"
              />
            </div>
            <p className="text-xs leading-relaxed text-text-muted">{latencyMode.description}</p>
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h3 className={sectionLabel}>Ordered Model Chain</h3>
          <Badge variant="primary">{combo.models.length} {combo.models.length === 1 ? "model" : "models"}</Badge>
          <p className="w-full text-xs tabular-nums text-text-muted">ctx {fmtK(comboCaps?.contextWindow)} · max {fmtK(comboCaps?.maxOutput)}</p>
        </div>
        <ComboModelList
          models={combo.models}
          kind={kind}
          onChange={changeModels}
          activeProviders={activeProviders}
          getCaps={getCaps}
          comboByName={comboByName}
          results={results}
          onResult={(modelId, result) => setStatus((prev) => ({ results: { ...prev.results, [modelId]: result } }))}
          disabled={busy || editing}
        />
      </div>

      {children}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="lg" onClick={cancelEdit} disabled={!editing || saving}>Cancel</Button>
        <Button type="submit" form={formId} size="lg" loading={saving} disabled={!editing || !!aliasError}>Save</Button>
      </div>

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
  );
}
