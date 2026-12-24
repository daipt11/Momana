"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Button } from "@/shared/components";
import { getProviderCustomModelRows } from "@/shared/utils/providerCustomModels";
import ModelListRow from "./ModelListRow";
import { useNotificationStore } from "@/store/notificationStore";

export default function CompatibleModelsSection({ providerStorageAlias, providerDisplayAlias, modelAliases, customModels, copied, onCopy, onDeleteAlias, onAddCustomModel, onDeleteCustomModel, connections, isAnthropic, builtInModels = [], disabledModelIds = [], onDisableModel, getModelCaps, description, onTestModel, testResults, testLatencies, testingModelIds, children }) {
  const notify = useNotificationStore();
  const [newModel, setNewModel] = useState("");
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [testingModelId, setTestingModelId] = useState(null);
  const [modelTestResults, setModelTestResults] = useState({});
  const [modelTestErrors, setModelTestErrors] = useState({});
  const [modelLatencies, setModelLatencies] = useState({});

  const handleTestModel = async (modelId) => {
    if (testingModelId) return;
    setTestingModelId(modelId);
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: `${providerStorageAlias}/${modelId}` }),
      });
      const data = await res.json();
      setModelTestResults((prev) => ({ ...prev, [modelId]: data.ok ? "ok" : "error" }));
      setModelLatencies((prev) => ({ ...prev, [modelId]: data.latencyMs ?? null }));
      setModelTestErrors((prev) => {
        const next = { ...prev };
        if (data.ok) delete next[modelId];
        else next[modelId] = data.error || "Model not reachable";
        return next;
      });
    } catch {
      setModelTestResults((prev) => ({ ...prev, [modelId]: "error" }));
      setModelLatencies((prev) => ({ ...prev, [modelId]: null }));
      setModelTestErrors((prev) => ({ ...prev, [modelId]: "Network error" }));
    } finally {
      setTestingModelId(null);
    }
  };

  const customModelRows = getProviderCustomModelRows({
    customModels,
    modelAliases,
    providerAlias: providerStorageAlias,
    type: "llm",
    builtInModels,
  });
  const allModels = [
    ...customModelRows,
    ...builtInModels.map((model) => ({ ...model, source: "builtin" })),
  ];
  const existingModelIds = new Set(allModels.map((model) => model.id));
  const visibleModels = allModels.filter((model) => model.source !== "builtin" || !disabledModelIds.includes(model.id));

  const handleAdd = async () => {
    if (!newModel.trim() || adding) return;
    const modelId = newModel.trim();
    if (existingModelIds.has(modelId)) {
      notify.warning("Model already exists for this provider.");
      return;
    }

    setAdding(true);
    try {
      await onAddCustomModel(modelId);
      setNewModel("");
    } catch (error) {
      console.log("Error adding model:", error);
    } finally {
      setAdding(false);
    }
  };

  const handleImport = async () => {
    if (importing) return;
    const activeConnection = connections.find((conn) => conn.isActive !== false);
    if (!activeConnection) return;

    setImporting(true);
    try {
      const res = await fetch(`/api/providers/${activeConnection.id}/models`);
      const data = await res.json();
      if (!res.ok) {
        notify.error(data.error || "Failed to import models");
        return;
      }
      const models = data.models || [];
      if (models.length === 0) {
        notify.warning("No models returned from /models.");
        return;
      }
      let importedCount = 0;
      const importedModelIds = new Set(existingModelIds);
      for (const model of models) {
        const modelId = model.id || model.name || model.model;
        if (!modelId) continue;
        if (importedModelIds.has(modelId)) continue;
        await onAddCustomModel(modelId);
        importedModelIds.add(modelId);
        importedCount += 1;
      }
      if (importedCount === 0) {
        notify.warning("No new models were added.");
      }
    } catch (error) {
      console.log("Error importing models:", error);
    } finally {
      setImporting(false);
    }
  };

  const canImport = connections.some((conn) => conn.isActive !== false);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">
        {description || `Add ${isAnthropic ? "Anthropic" : "OpenAI"}-compatible models manually or import them from the /models endpoint.`}
      </p>

      <div className="flex items-end gap-2 flex-wrap">
        <div className="flex-1 min-w-0 basis-60">
          <label htmlFor="new-compatible-model-input" className="text-xs text-text-muted mb-1 block">Model ID</label>
          <input
            id="new-compatible-model-input"
            type="text"
            value={newModel}
            onChange={(e) => setNewModel(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            placeholder={isAnthropic ? "claude-3-opus-20240229" : "gpt-4o"}
            className="w-full px-3 py-2 text-sm border border-border rounded-md bg-surface focus:outline-none focus:border-brand-500"
          />
        </div>
        <Button size="sm" icon="add" onClick={handleAdd} disabled={!newModel.trim() || adding}>
          {adding ? "Adding..." : "Add"}
        </Button>
        <Button size="sm" variant="secondary" icon="download" onClick={handleImport} disabled={!canImport || importing}>
          {importing ? "Importing..." : "Import from /models"}
        </Button>
      </div>

      {!canImport && (
        <p className="text-xs text-text-muted">
          Add a connection to enable importing models.
        </p>
      )}

      {visibleModels.length > 0 && (
        <div className="flex flex-col gap-4">
          {visibleModels.map(({ id, alias, source, name }) => (
            <ModelListRow
              key={`${source}-${providerStorageAlias}/${id}`}
              modelId={id}
              fullModel={`${providerDisplayAlias}/${id}`}
              copied={copied}
              onCopy={onCopy}
              onRemove={() => source === "builtin" ? onDisableModel(id) : source === "custom" ? onDeleteCustomModel(id) : onDeleteAlias(alias)}
              removeTitle={source === "builtin" ? "Disable this model" : "Remove model"}
              name={getModelCaps ? name : undefined}
              caps={getModelCaps?.(id)}
              onTest={onTestModel ? () => onTestModel(id) : connections.length > 0 ? () => handleTestModel(id) : undefined}
              testStatus={testResults?.[id] || modelTestResults[id]}
              latencyMs={testResults ? testLatencies?.[id] : modelLatencies[id]}
              isTesting={testingModelIds ? testingModelIds.has(id) : testingModelId === id}
            />
          ))}
        </div>
      )}
      {children}
      {Object.entries(modelTestErrors).map(([modelId, error]) => (
        <div key={modelId} className="rounded-lg border border-border bg-surface-2 p-3">
          <button type="button" aria-label={`Dismiss error for ${modelId}`} className="float-right p-1 rounded-md text-text-muted hover:text-text-main hover:bg-surface-3 transition-colors" onClick={() => setModelTestErrors((prev) => { const next = { ...prev }; delete next[modelId]; return next; })}>
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
          <p className="text-xs font-mono font-medium break-words">{modelId}</p>
          <p className="text-xs text-danger break-words whitespace-pre-wrap mt-0.5">{error}</p>
        </div>
      ))}
    </div>
  );
}

CompatibleModelsSection.propTypes = {
  providerStorageAlias: PropTypes.string.isRequired,
  providerDisplayAlias: PropTypes.string.isRequired,
  modelAliases: PropTypes.object.isRequired,
  customModels: PropTypes.arrayOf(PropTypes.object),
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  onDeleteAlias: PropTypes.func.isRequired,
  onAddCustomModel: PropTypes.func.isRequired,
  onDeleteCustomModel: PropTypes.func.isRequired,
  connections: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    isActive: PropTypes.bool,
  })).isRequired,
  isAnthropic: PropTypes.bool,
  builtInModels: PropTypes.arrayOf(PropTypes.object),
  disabledModelIds: PropTypes.arrayOf(PropTypes.string),
  onDisableModel: PropTypes.func,
  getModelCaps: PropTypes.func,
  description: PropTypes.string,
  onTestModel: PropTypes.func,
  testResults: PropTypes.object,
  testLatencies: PropTypes.object,
  testingModelIds: PropTypes.instanceOf(Set),
  children: PropTypes.node,
};
