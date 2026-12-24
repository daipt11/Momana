"use client";

import { useEffect, useState } from "react";
import { Button, Input, Modal, Select } from "@/shared/components";
import { getPricingForModel } from "open-sse/providers/pricing.js";
import { PRICING_FIELDS, parseDraft, toDraft } from "./pricingDraft";

export const FIELD_LABELS = {
  input: "Input",
  output: "Output",
  cached: "Cached",
  reasoning: "Reasoning",
  cache_creation: "Cache write",
};

const fetchJson = async (url) => {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(url);
  return response.json();
};

// `row` is the override being edited, or null to add one.
export default function PricingOverrideModal({ row, overrides, providerName, onClose, onSaved }) {
  const [provider, setProvider] = useState(row?.provider ?? "");
  const [model, setModel] = useState(row?.model ?? "");
  const [draft, setDraft] = useState(() => toDraft(row?.pricing));
  const [touched, setTouched] = useState(false);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [providerIds, setProviderIds] = useState([]);
  const [models, setModels] = useState([]);

  useEffect(() => {
    if (row) return;
    // Both lists only help with typing; the form works without them.
    Promise.allSettled([fetchJson("/api/usage/providers"), fetchJson("/api/providers")]).then(([used, connected]) => {
      setProviderIds([...new Set([
        ...(used.value?.providers ?? []).map((item) => item.id),
        ...(connected.value?.connections ?? []).map((item) => item.provider),
      ].filter(Boolean))]);
    });
    fetchJson("/api/usage/stats?period=30d")
      .then((stats) => setModels([...new Set(Object.values(stats.byModel ?? {}).map((item) => item.rawModel).filter(Boolean))].sort()))
      .catch(() => {});
  }, [row]);

  const prefill = (nextProvider, nextModel) => {
    if (row || touched) return;
    setDraft(toDraft(nextProvider && nextModel ? getPricingForModel(nextProvider, nextModel.trim()) : null));
  };

  const providerOptions = (row ? [row.provider] : providerIds)
    .map((id) => ({ value: id, label: providerName(id) === id ? id : `${providerName(id)} (${id})` }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const name = row ? row.model : model.trim();
    const parsed = parseDraft(draft);
    const nextErrors = { ...parsed.errors };
    if (!provider) nextErrors.provider = "Required";
    if (!name) nextErrors.model = "Required";
    else if (!row && Object.hasOwn(overrides[provider] ?? {}, name)) {
      nextErrors.model = "This model already has an override. Edit it instead.";
    }
    setErrors(nextErrors);
    setSaveError("");
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    try {
      const response = await fetch("/api/pricing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [provider]: { [name]: parsed.pricing } }),
      });
      if (response.ok) return onSaved();
      const data = await response.json().catch(() => ({}));
      setSaveError(data.error || "Failed to save override");
    } catch {
      setSaveError("Failed to save override");
    }
    setSaving(false);
  };

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      title={row ? "Edit override" : "Add override"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="pricing-override-form" loading={saving}>Save</Button>
        </>
      }
    >
      <form id="pricing-override-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Select
          label="Provider"
          required
          disabled={!!row}
          value={provider}
          options={providerOptions}
          placeholder="Select a provider"
          error={errors.provider}
          onChange={(event) => {
            setProvider(event.target.value);
            prefill(event.target.value, model);
          }}
        />
        <Input
          label="Model"
          required
          disabled={!!row}
          value={model}
          list="pricing-override-models"
          autoComplete="off"
          error={errors.model}
          onChange={(event) => {
            setModel(event.target.value);
            prefill(provider, event.target.value);
          }}
        />
        <datalist id="pricing-override-models">
          {models.map((name) => <option key={name} value={name} />)}
        </datalist>
        <p className="text-xs text-text-muted">
          Rates are in $ per 1M tokens. These rates replace all built-in rates for this provider and model. If cached, reasoning or cache write is blank or 0, it is billed at this override&apos;s input, output and input rate respectively.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {PRICING_FIELDS.map((field) => (
            <Input
              key={field}
              label={FIELD_LABELS[field]}
              required={field === "input" || field === "output"}
              inputMode="decimal"
              value={draft[field]}
              error={errors[field]}
              onChange={(event) => {
                setTouched(true);
                setDraft((current) => ({ ...current, [field]: event.target.value }));
              }}
            />
          ))}
        </div>
        {saveError && <p role="alert" className="text-sm text-danger">{saveError}</p>}
      </form>
    </Modal>
  );
}
