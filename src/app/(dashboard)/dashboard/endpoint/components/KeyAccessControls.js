"use client";

// Per-API-key access control on the Endpoint page.
// "Restrict access" toggle per key; when on, the key may call only the listed
// combos/models, shown as removable badges. Entries are picked with the same
// shared ModelSelectModal the combo editor uses (combos first, then models).
import { useState } from "react";
import PropTypes from "prop-types";
import { Toggle, ModelSelectModal } from "@/shared/components";

export default function KeyAccessControls({ apiKey, onChange, onRequestRestrict, className = "" }) {
  const access = apiKey.access || { restricted: false, allow: [] };
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeProviders, setActiveProviders] = useState([]);
  const [modelAliases, setModelAliases] = useState({});

  const openPicker = async () => {
    setPickerOpen(true);
    // Same sources the combo editor feeds the picker with.
    try {
      const [providersRes, aliasRes] = await Promise.all([fetch("/api/providers"), fetch("/api/models/alias")]);
      if (providersRes.ok) setActiveProviders((await providersRes.json()).connections || []);
      if (aliasRes.ok) setModelAliases((await aliasRes.json()).aliases || {});
    } catch (error) {
      console.log("Error loading picker data:", error);
    }
  };

  const setAllow = (allow) => onChange({ restricted: true, allow });
  const add = (model) => {
    const value = model?.value;
    if (value && !access.allow.some((e) => e.toLowerCase() === value.toLowerCase())) setAllow([...access.allow, value]);
  };
  const remove = (value) => setAllow(access.allow.filter((e) => e !== value));

  return (
    <div className={className} data-testid="key-access">
      {/* Wrapping label gives the switch its accessible name; clicking the text toggles too. */}
      <label className="inline-flex cursor-pointer items-center gap-2 py-1.5">
        <Toggle
          size="sm"
          checked={access.restricted}
          onChange={(checked) => (checked ? onRequestRestrict() : onChange({ restricted: false, allow: access.allow }))}
        />
        <span className="text-[13px] text-text-muted">Restrict access</span>
      </label>
      {access.restricted && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {access.allow.length === 0 && (
            <span className="text-xs text-warning">No combos or models allowed — this key can call nothing.</span>
          )}
          {access.allow.map((entry) => (
            <code key={entry} className="flex items-center gap-1 rounded-[6px] border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs text-text-main">
              {entry}
              <button
                type="button"
                onClick={() => remove(entry)}
                className="inline-flex items-center justify-center rounded-[4px] text-text-muted hover:text-danger transition-colors focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]"
                title={`Remove ${entry}`}
                aria-label={`Remove ${entry}`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[14px] leading-none">close</span>
              </button>
            </code>
          ))}
          <button
            type="button"
            onClick={openPicker}
            className="flex items-center gap-0.5 rounded-[6px] border border-dashed border-border px-2 py-0.5 text-xs font-medium text-text-main hover:border-brand-500/50 hover:bg-surface-2 transition-colors focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)]"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[14px] leading-none">add</span>
            Add combo or model
          </button>
        </div>
      )}
      {pickerOpen && (
        <ModelSelectModal
          isOpen={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSelect={add}
          onDeselect={(model) => remove(access.allow.find((e) => e.toLowerCase() === String(model?.value).toLowerCase()))}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title={`Allowed for "${apiKey.name}"`}
          addedModelValues={access.allow}
          closeOnSelect={false}
        />
      )}
    </div>
  );
}

KeyAccessControls.propTypes = {
  apiKey: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
    access: PropTypes.shape({ restricted: PropTypes.bool, allow: PropTypes.arrayOf(PropTypes.string) }),
  }).isRequired,
  onChange: PropTypes.func.isRequired,
  onRequestRestrict: PropTypes.func.isRequired,
  className: PropTypes.string,
};
