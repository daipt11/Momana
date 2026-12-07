"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Button, Input, Modal, Select } from "@/shared/components";
import { API_TYPE_OPTIONS, resolveApiType } from "./customApiTypes";
import { TEAMSOCLO_PRESET } from "@/shared/constants/teamsoclo";
import { NGHIMMO_PRESET } from "@/shared/constants/nghimmo";

function AddCompatibleModal({ isOpen, onClose, onCreated, embedded = false }) {
  const initialFormData = () => ({
    name: "",
    prefix: "",
    apiType: "openai-chat",
    baseUrl: resolveApiType("openai-chat").defaultBaseUrl,
  });

  const [formData, setFormData] = useState(initialFormData);
  const [submitting, setSubmitting] = useState(false);
  const config = resolveApiType(formData.apiType);

  const handleApiTypeChange = (e) => {
    const value = e.target.value;
    setFormData((prev) => ({
      ...prev,
      apiType: value,
      baseUrl: prev.baseUrl === resolveApiType(prev.apiType).defaultBaseUrl
        ? resolveApiType(value).defaultBaseUrl
        : prev.baseUrl,
    }));
  };

  const handleSubmit = async () => {
    if (!formData.name.trim() || !formData.prefix.trim() || !formData.baseUrl.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/provider-nodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name,
          prefix: formData.prefix,
          ...(config.apiType ? { apiType: config.apiType } : {}),
          baseUrl: formData.baseUrl,
          type: config.type,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        onCreated(data.node);
        setFormData(initialFormData());
      }
    } catch (error) {
      console.log(`Error creating ${config.errorLabel} node:`, error);
    } finally {
      setSubmitting(false);
    }
  };

  const form = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-text-muted">Presets:</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setFormData({
              name: TEAMSOCLO_PRESET.name,
              prefix: TEAMSOCLO_PRESET.prefix,
              apiType: TEAMSOCLO_PRESET.apiType,
              baseUrl: TEAMSOCLO_PRESET.baseUrl,
            })}
          >
            Teamsoclo (CDK)
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setFormData({
              name: NGHIMMO_PRESET.name,
              prefix: NGHIMMO_PRESET.prefix,
              apiType: NGHIMMO_PRESET.apiType,
              baseUrl: NGHIMMO_PRESET.baseUrl,
            })}
          >
            Nghimmo (top-up)
          </Button>
        </div>
        <Input
          label="Name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder={config.namePlaceholder}
          hint="Required. A friendly label for this node."
        />
        <Input
          label="Prefix"
          value={formData.prefix}
          onChange={(e) => setFormData({ ...formData, prefix: e.target.value })}
          placeholder={config.prefixPlaceholder}
          hint="Required. Used as the provider prefix for model IDs."
          inputClassName="font-mono"
        />
        <Select
          label="API Type"
          options={API_TYPE_OPTIONS}
          value={formData.apiType}
          onChange={handleApiTypeChange}
        />
        <Input
          label="Base URL"
          value={formData.baseUrl}
          onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
          placeholder={config.defaultBaseUrl}
          hint={config.baseUrlHint}
          inputClassName="font-mono"
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            onClick={handleSubmit}
            fullWidth
            disabled={
              !formData.name.trim() ||
              !formData.prefix.trim() ||
              !formData.baseUrl.trim() ||
              submitting
            }
          >
            {submitting ? "Creating..." : "Create"}
          </Button>
          <Button onClick={onClose} variant="ghost" fullWidth>
            Cancel
          </Button>
        </div>
      </div>
  );

  return embedded ? form : (
    <Modal isOpen={isOpen} title="Add custom provider" onClose={onClose}>
      {form}
    </Modal>
  );
}

AddCompatibleModal.propTypes = {
  embedded: PropTypes.bool,
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onCreated: PropTypes.func.isRequired,
};

export default AddCompatibleModal;
